import {
  countByType,
  countByTypeInFolder,
  countUncategorised,
  listAssets,
  listFolderSummaries,
  listRecent,
  searchAssets,
  type Asset,
  type FolderSummary,
  type MediaFilter,
} from '../db';
import type { MediaItem } from './mediaLibrary';
import { ensureRepacked } from './repackVideos';
import { ensureVideoFacts } from './videoThumbnails';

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
  /**
   * What to draw on the card. One chosen cover, or up to four for the
   * collage that stands in when nobody has chosen.
   */
  coverUris: readonly string[];
  /** Whether a cover was chosen, as opposed to the newest four standing in. */
  hasCover: boolean;
};

export type LibrarySnapshot = {
  folders: readonly Folder[];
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
    folderId: asset.folderId,
    createdAt: asset.importedAt,
  };
}

function toFolder(summary: FolderSummary): Folder {
  return {
    id: summary.id,
    name: summary.name,
    itemCount: summary.itemCount,
    locked: summary.isPrivate,
    // A locked folder shows no thumbnails at all. The lock badge used to sit
    // on top of four pictures of what it was meant to be keeping shut.
    coverUris: summary.isPrivate ? [] : summary.coverPaths.map(toFileUri),
    hasCover: !summary.isPrivate && summary.coverAssetId !== undefined,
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
  const [summaries, counts, uncategorised] = await Promise.all([
    listFolderSummaries(filter),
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
      hasCover: false,
    });
  }

  return {
    folders,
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
/**
 * Make the thumbnails this folder's videos are still missing.
 *
 * Separate from reading the folder, and never awaited before the grid draws.
 * Decoding a frame takes long enough that a folder of videos sat on its own
 * empty state for a second first, which read as an empty folder rather than
 * a slow one.
 *
 * Resolves true when anything changed, which is the caller's cue to read the
 * folder again. A length filled in counts: the tile has a badge now that it
 * did not have a moment ago.
 */
export async function fillVideoGaps(folderId: string): Promise<boolean> {
  const key = folderId === UNCATEGORISED_ID ? null : folderId;
  const assets = await listAssets({ folderId: key, limit: 200 });

  // Rewriting comes first and, when it finds work, finishes the pass there.
  // The rows this read returned still name the file that has just been
  // replaced, so asking the next step about them would be asking about a path
  // that no longer exists. Returning true sends the caller back for a fresh
  // read, and the facts are filled from the mp4 on the pass after this one --
  // which is the point, since a transport stream will not say how long it is
  // and an mp4 will.
  if ((await ensureRepacked(assets)) > 0) return true;

  return (await ensureVideoFacts(assets)) > 0;
}

/**
 * Library items whose file name contains the term.
 *
 * Nothing in a locked folder comes back; the query excludes them. An empty or
 * blank term returns nothing rather than everything, so clearing the field
 * empties the results instead of dumping the whole library into them.
 */
/**
 * Lately imported items for the screen that shows them.
 *
 * A longer list than the library ever carried: that was a strip of the last
 * few, this is the reason the screen exists.
 */
export async function loadRecent(
  limit = 120,
): Promise<readonly MediaItem[]> {
  const assets = await listRecent(limit);
  return assets.map(toMediaItem);
}

export async function searchLibrary(
  term: string,
): Promise<readonly MediaItem[]> {
  const trimmed = term.trim();
  if (trimmed.length === 0) return [];
  const assets = await searchAssets(trimmed);
  return assets.map(toMediaItem);
}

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

  return {
    items: assets.map(toMediaItem),
    videoCount: counts.videoCount,
    photoCount: counts.photoCount,
  };
}
