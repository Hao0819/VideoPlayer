import { exists, unlink } from '@dr.pogodin/react-native-fs';
import { CameraRoll } from '@react-native-camera-roll/camera-roll';
import { deleteAssets as deleteAssetRows, getAssets } from '../db';

/** How a batch of items fared. */
export type BulkResult = {
  ok: number;
  failed: number;
  /** Items that were not attempted, and why is particular to each action. */
  skipped: number;
};

/**
 * Whether this file can go back to the gallery.
 *
 * camera-roll decides the MediaStore bucket from the file's extension, not
 * from the type option: on Android Q and above that option is only read on
 * the pre-Q branch. A file with no extension therefore lands in Images with a
 * null mime type, whatever it actually is. Our names carry an extension
 * derived from the mime type at import, but an unrecognised type gets none,
 * so those are refused here rather than written as a broken gallery entry.
 */
function canExport(fileName: string): boolean {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 && dot < fileName.length - 1;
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
    if (!canExport(asset.fileName)) {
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
