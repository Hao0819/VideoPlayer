import {
  countByType,
  countByTypeInFolder,
  countUncategorised,
  listAssets,
  listFolderSummaries,
  listRecent,
  type Asset,
  type FolderSummary,
  type MediaFilter,
} from '../db';
import type { MediaItem } from './mediaLibrary';
import { ensureThumbnails } from './videoThumbnails';

export type { MediaFilter };

/**
 * The id the Uncategorised row carries on screen.
 *
 * Uncategorised is stored as `folder_id IS NULL`, not as a row, so it has no
 * real id (schema.ts explains why). This sentinel lets it travel through the
 * same list and the same navigation params as a real folder; the folder screen
 * reads it back as "no folder".
 */
export const UNCATEGORISED_ID = '__uncategorised__';

export type Folder = {
  id: string;
  name: string;
  itemCount: number;
  /** A private folder; opening it requires biometric unlock */
  locked: boolean;
  /** Up to four thumbnails for the cover collage; empty slots render as blocks */
  coverUris: readonly string[];
};

export type LibrarySnapshot = {
  folders: readonly Folder[];
  recent: readonly MediaItem[];
  videoCount: number;
  photoCount: number;
};

/**
 * A path in private storage, as something an <Image> or the player can load.
 *
 * Stored as a plain filesystem path rather than a uri, because that is what
 * the copy step produces and what a later integrity check would stat. The
 * file:// prefix is a presentation detail, so it is added here.
 */
function toFileUri(path: string): string {
  return path.startsWith('file://') ? path : `file://${path}`;
}

/**
 * Present a stored asset as something the thumbnail grid can draw.
 *
 * MediaItem was written for gallery items, and an imported asset is not one:
 * it has a private path instead of a content:// uri, and its pixel size was
 * never recorded. They overlap on everything the grid actually reads, so the
 * mapping is this shallow -- but the two should become separate types once the
 * import flow starts filling in dimensions.
 */
function toMediaItem(asset: Asset): MediaItem {
  return {
    uri: toFileUri(asset.privatePath),
    thumbUri:
      asset.thumbPath === undefined ? undefined : toFileUri(asset.thumbPath),
    assetId: asset.id,
    type: asset.type,
    filename: asset.fileName,
    width: 0,
    height: 0,
    size: asset.size,
    durationMs: asset.durationMs,
    createdAt: asset.importedAt,
  };
}

function toFolder(summary: FolderSummary): Folder {
  return {
    id: summary.id,
    name: summary.name,
    itemCount: summary.itemCount,
    locked: summary.isPrivate,
    coverUris: summary.coverPaths.map(toFileUri),
  };
}

/**
 * Read the library.
 *
 * Four queries, and the filter goes into every one of them rather than being
 * applied to the results: that is the whole reason the records are in SQLite
 * instead of a JSON file.
 *
 * They run together. None depends on another, and serialising them would make
 * the screen wait for the sum of four round trips rather than the slowest one.
 */
export async function loadLibrary(
  filter: MediaFilter,
): Promise<LibrarySnapshot> {
  const [summaries, recent, counts, uncategorised] = await Promise.all([
    listFolderSummaries(filter),
    listRecent(20),
    countByType(),
    countUncategorised(filter),
  ]);

  const folders = summaries.map(toFolder);

  // Uncategorised appears only when it holds something. An empty row for a
  // folder the user never made would just be noise.
  if (uncategorised > 0) {
    folders.push({
      id: UNCATEGORISED_ID,
      name: '',
      itemCount: uncategorised,
      locked: false,
      coverUris: [],
    });
  }

  return {
    folders,
    recent: recent.map(toMediaItem),
    videoCount: counts.videoCount,
    photoCount: counts.photoCount,
  };
}

/**
 * One folder's contents, for the folder screen.
 *
 * Pass null for Uncategorised. The screen holds the sentinel id that travels
 * in navigation params, so translating it back to "no folder" happens here
 * rather than in every caller.
 */
export async function loadFolderContents(folderId: string): Promise<{
  items: readonly MediaItem[];
  videoCount: number;
  photoCount: number;
}> {
  const key = folderId === UNCATEGORISED_ID ? null : folderId;
  const [assets, counts] = await Promise.all([
    listAssets({ folderId: key, limit: 200 }),
    countByTypeInFolder(key),
  ]);

  // Videos imported before thumbnails existed, or whose frame has not been
  // read yet, get one here. Awaited rather than left running: the grid is
  // about to draw, and a tile that fills in a moment later looks like a bug.
  const made = await ensureThumbnails(assets);
  const withThumbs =
    made.size === 0
      ? assets
      : assets.map(asset => {
          const path = made.get(asset.id);
          return path === undefined ? asset : { ...asset, thumbPath: path };
        });

  return {
    items: withThumbs.map(toMediaItem),
    videoCount: counts.videoCount,
    photoCount: counts.photoCount,
  };
}
