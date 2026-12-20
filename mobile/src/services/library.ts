import {
  countByType,
  countByTypeInFolder,
  countUncategorised,
  listAssets,
  listFolderSummaries,
  listRecent,
  searchAssets,
  setAssetSize,
  type Asset,
  type FolderSummary,
  type MediaFilter,
} from '../db';
import type { MediaItem } from './mediaLibrary';
import { Image } from 'react-native';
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
  /** Items in it and in everything under it. */
  itemCount: number;
  /** How many folders are directly inside it. Zero for Uncategorised. */
  childCount: number;
  /** A private folder; opening it requires biometric unlock */
  locked: boolean;
  /** Kept at the top of the list it is in. */
  pinned: boolean;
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
    // Zero still means "nobody has measured this", which is what every
    // caller but the reader already treats it as.
    width: asset.width ?? 0,
    height: asset.height ?? 0,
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
    childCount: summary.childCount,
    locked: summary.isPrivate,
    pinned: summary.pinnedAt !== undefined,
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
  //
  // First, not last. Everything imported without a folder lands in it, so it
  // is the one that gets opened most, and below a long list of folders that
  // meant scrolling to the bottom every time.
  if (uncategorised > 0) {
    folders.unshift({
      id: UNCATEGORISED_ID,
      name: '',
      itemCount: uncategorised,
      childCount: 0,
      locked: false,
    // Uncategorised is already first; pinning it would mean nothing.
    pinned: false,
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
export async function fillThumbnails(folderId: string): Promise<boolean> {
  const key = folderId === UNCATEGORISED_ID ? null : folderId;
  const assets = await listAssets({ folderId: key, limit: EVERYTHING });
  return (await ensureVideoFacts(assets)) > 0;
}

/**
 * Measure this folder's pictures, for the pages that have not been measured.
 *
 * Started when the folder is opened, not when a page is. A reader that
 * stacks pages has to know how tall every one of them is before it can put
 * any of them anywhere, and finding that out one page at a time, while
 * scrolling, is what makes it guess and then correct itself. Browsing the
 * grid is dead time that can pay for the whole folder instead.
 *
 * Image.getSize reads the header, not the pixels, so this does not decode
 * anything -- it is the cheap half of opening a file. It is still one file
 * open per picture, so it runs a few at a time rather than all at once.
 *
 * Resolves true when anything was written, which is the caller's cue to
 * read the folder again.
 */
export async function fillDimensions(folderId: string): Promise<boolean> {
  const key = folderId === UNCATEGORISED_ID ? null : folderId;
  const assets = await listAssets({ folderId: key, limit: EVERYTHING });
  const todo = assets.filter(
    asset => asset.type === 'photo' && asset.width === undefined,
  );
  if (todo.length === 0) return false;

  let written = 0;
  for (let at = 0; at < todo.length; at += MEASURE_AT_ONCE) {
    const batch = todo.slice(at, at + MEASURE_AT_ONCE);
    const sizes = await Promise.all(
      batch.map(
        asset =>
          new Promise<{ id: string; w: number; h: number } | null>(resolve => {
            Image.getSize(
              toFileUri(asset.privatePath),
              (w, h) =>
                resolve(w > 0 && h > 0 ? { id: asset.id, w, h } : null),
              // Unreadable. Left unmeasured rather than written as zero,
              // so a later pass tries it again; a file that is simply
              // broken costs one header read each time the folder opens,
              // which is the cheaper mistake of the two.
              () => resolve(null),
            );
          }),
      ),
    );
    for (const size of sizes) {
      if (size === null) continue;
      await setAssetSize(size.id, size.w, size.h);
      written += 1;
    }
  }
  return written > 0;
}

/** How many headers to read at a time, so a big folder does not stall. */
const MEASURE_AT_ONCE = 8;

/**
 * Library items whose file name contains the term.
 *
 * Nothing in a locked folder comes back; the query excludes them. An empty or
 * blank term returns nothing rather than everything, so clearing the field
 * empties the results instead of dumping the whole library into them.
 */
/**
 * No limit, for reading a whole folder. SQLite takes a negative LIMIT as
 * "all of them".
 *
 * A folder was read at most 200 items deep, a number picked to keep the first
 * read quick. It never was a rule, and past it a folder silently showed less
 * than it held -- in the grid and in the list under the player alike. A
 * folder is a few thousand rows at the very most, which is nothing to read;
 * the thumbnails, which are the slow part, have their own per-pass limit.
 */
const EVERYTHING = -1;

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

/**
 * What is in a folder: the folders inside it, and its own items.
 *
 * Only its own items. A subfolder's contents are shown by opening it, the
 * way every file list works -- the counts on the subfolder's card already
 * say how much is down there. Uncategorised holds no folders: it is the
 * absence of a folder, so nothing can be filed under it.
 */
export async function loadFolderContents(folderId: string): Promise<{
  folders: readonly Folder[];
  items: readonly MediaItem[];
  videoCount: number;
  photoCount: number;
}> {
  const key = folderId === UNCATEGORISED_ID ? null : folderId;
  const [assets, counts, children] = await Promise.all([
    listAssets({ folderId: key, limit: EVERYTHING }),
    countByTypeInFolder(key),
    key === null
      ? Promise.resolve([] as readonly FolderSummary[])
      : listFolderSummaries('all', key),
  ]);

  return {
    folders: children.map(toFolder),
    items: assets.map(toMediaItem),
    videoCount: counts.videoCount,
    photoCount: counts.photoCount,
  };
}
