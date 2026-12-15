import {
  copyFile,
  exists,
  mkdir,
  unlink,
} from '@dr.pogodin/react-native-fs';
import { CameraRoll } from '@react-native-camera-roll/camera-roll';
import {
  deleteAssets as deleteAssetRows,
  getAssets,
  insertAsset,
  newId,
} from '../db';
import { MEDIA_DIR } from './importMedia';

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
 * Whether this file can go back to the gallery.
 *
 * camera-roll decides the MediaStore bucket from the file's extension, not
 * from the type option: on Android Q and above that option is only read on
 * the pre-Q branch. A file with no extension therefore lands in Images with a
 * null mime type, whatever it actually is.
 *
 * This asks the stored path, which is the file being handed over. It used to
 * ask fileName, which is the name the gallery gave the item and on Android
 * is its numeric media id -- no extension on any of them, so every export
 * was skipped and the feature did nothing at all.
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
export async function exportToGallery(
  assetIds: readonly string[],
): Promise<BulkResult> {
  const assets = await getAssets(assetIds);
  let ok = 0;
  let failed = 0;
  let skipped = 0;

  for (const asset of assets) {
    if (!canExport(asset.privatePath)) {
      skipped++;
      continue;
    }
    try {
      await CameraRoll.saveAsset(`file://${asset.privatePath}`, {
        type: asset.type === 'video' ? 'video' : 'photo',
      });
      ok++;
    } catch {
      failed++;
    }
  }

  return { ok, failed, skipped };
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
 * Delete items from the app for good.
 *
 * The file goes first and the row only once it is gone. The other order
 * leaves a file nothing points at: invisible, and still taking up the space.
 * A file already missing is not a failure -- the row should go either way.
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
      removable.push(asset.id);
    } catch {
      // The row stays, so the item is still listed and can be tried again.
      failed++;
    }
  }

  const ok = await deleteAssetRows(removable);
  return { ok, failed, skipped: 0 };
}
