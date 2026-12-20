import {
  copyFile,
  exists,
  mkdir,
  stat,
  unlink,
} from '@dr.pogodin/react-native-fs';
import { CameraRoll } from '@react-native-camera-roll/camera-roll';
import { sidecarsOf } from './storage';
import {
  deleteAssets as deleteAssetRows,
  getAssets,
  insertAsset,
  newId,
} from '../db';
import { MEDIA_DIR } from './importMedia';
import { exportFile } from './mediaExport';

/** How a batch of items fared. */
export type BulkResult = {
  ok: number;
  failed: number;
  /** Items that were not attempted, and why is particular to each action. */
  skipped: number;
};

/** The extension on a stored file, dot included, or an empty string. */
function extensionOf(path: string): string {
  const slash = path.lastIndexOf('/');
  const dot = path.lastIndexOf('.');
  return dot > slash + 1 && dot < path.length - 1 ? path.slice(dot) : '';
}

/**
 * Whether camera-roll can be trusted with this file. Only for the fallback
 * path: the native one reads the file's real type and needs no name.
 *
 * camera-roll decides the MediaStore bucket from the file's extension, not
 * from the type option: on Android Q and above that option is only read on
 * the pre-Q branch. A file with no extension therefore lands in Images with a
 * null mime type, whatever it actually is.
 *
 * It asks the stored path, which is the file being handed over. It used to
 * ask fileName, which is the name the gallery gave the item and on Android
 * is its numeric media id -- no extension on any of them, so every export
 * was skipped and the feature did nothing at all.
 *
 * Even against the stored path this still turned away whole formats, because
 * the name only carries an extension when the import recognised the type.
 * Nine transport streams had no name to go by. That is what the native path
 * fixes; this is what is left for Android 9.
 */
function canExport(privatePath: string): boolean {
  return extensionOf(privatePath) !== '';
}

/**
 * Copy items back out to the system gallery.
 *
 * The plan document asks for this against the risk it names: the private
 * directory goes when the app is uninstalled, so there has to be a way out.
 * The app's copy stays where it is -- this is a copy out, not a move.
 *
 * No permission is involved. Inserting into MediaStore is something any app
 * may do for media it writes itself, and the file is read from our own
 * storage.
 */
/** An export, plus how many the gallery would not take. */
export type ExportResult = BulkResult & {
  /** Went to Downloads because the gallery refused the format. */
  toDownloads: number;
};

export async function exportToGallery(
  assetIds: readonly string[],
): Promise<ExportResult> {
  const assets = await getAssets(assetIds);
  let ok = 0;
  let failed = 0;
  let skipped = 0;
  let toDownloads = 0;

  for (const asset of assets) {
    const isVideo = asset.type === 'video';

    // The native path reads the file's real type and writes it into
    // MediaStore itself, so a name without an extension is no obstacle.
    const landed = await exportFile(asset.privatePath, isVideo);
    if (landed !== null) {
      ok++;
      if (landed === 'downloads') toDownloads++;
      continue;
    }

    // Android 9 and below, or a build whose native side is older than this
    // file. camera-roll reads the extension, so the old guard still applies.
    if (!canExport(asset.privatePath)) {
      skipped++;
      continue;
    }
    try {
      await CameraRoll.saveAsset(`file://${asset.privatePath}`, {
        type: isVideo ? 'video' : 'photo',
      });
      ok++;
    } catch {
      failed++;
    }
  }

  return { ok, failed, skipped, toDownloads };
}

/**
 * Copy items into another folder, leaving the originals where they are.
 *
 * A real second copy of the file, not a second row pointing at one file.
 * Sharing the file would mean deleting either item takes the other's content
 * away with it, and nothing in the app would show that it had.
 *
 * The thumbnail is deliberately not carried over: the copy gets its own on
 * the next read of its folder, for the same reason.
 */
export async function copyAssets(
  assetIds: readonly string[],
  targetFolderId: string | null,
): Promise<BulkResult> {
  const assets = await getAssets(assetIds);
  let ok = 0;
  let failed = 0;

  if (!(await exists(MEDIA_DIR))) {
    await mkdir(MEDIA_DIR);
  }

  for (const asset of assets) {
    const destination = `${MEDIA_DIR}/${newId()}${extensionOf(
      asset.privatePath,
    )}`;
    try {
      await copyFile(asset.privatePath, destination);
      await insertAsset({
        type: asset.type,
        fileName: asset.fileName,
        privatePath: destination,
        size: asset.size,
        durationMs: asset.durationMs,
        folderId: targetFolderId ?? undefined,
      });
      ok++;
    } catch {
      // Drop the half-written file, or a retry meets the UNIQUE constraint
      // on private_path with a file no row knows about.
      await unlink(destination).catch(() => {});
      failed++;
    }
  }

  return { ok, failed, skipped: 0 };
}

/**
 * How big a stored file is, or null when it cannot be read.
 *
 * Asked of the file rather than the database row, so it is right for
 * something played from outside the library and for a row imported before
 * sizes were recorded.
 */
export async function fileSize(path: string): Promise<number | null> {
  try {
    return Number((await stat(path)).size);
  } catch {
    return null;
  }
}

/**
 * Delete items from the app for good.
 *
 * The file goes first and the row only once it is gone. The other order
 * leaves a file nothing points at: invisible, and still taking up the space.
 * A file already missing is not a failure -- the row should go either way.
 *
 * The thumbnail and the keyframe index go with it. They used to be left
 * behind, so deleting a video freed the video's own bytes and nothing else,
 * and the leftovers had no row to find them by again.
 *
 * There is no undo. Where the original was deleted from the gallery at
 * import, this is the only copy, which is why the screen asks first.
 */
export async function deleteAssets(
  assetIds: readonly string[],
): Promise<BulkResult> {
  const assets = await getAssets(assetIds);
  const removable: string[] = [];
  let failed = 0;

  for (const asset of assets) {
    try {
      if (await exists(asset.privatePath)) {
        await unlink(asset.privatePath);
      }
      // After the media file, and never in its place: a sidecar that will
      // not go is not a reason to keep the item. reclaimSpace picks up
      // anything missed here on the next start.
      for (const sidecar of sidecarsOf(asset.privatePath, asset.thumbPath)) {
        await unlink(sidecar).catch(() => {});
      }
      removable.push(asset.id);
    } catch {
      // The row stays, so the item is still listed and can be tried again.
      failed++;
    }
  }

  const ok = await deleteAssetRows(removable);
  return { ok, failed, skipped: 0 };
}
