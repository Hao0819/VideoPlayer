import type { MediaItem } from './mediaLibrary';

/** The filter on the library home screen */
export type MediaFilter = 'all' | 'video' | 'photo';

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

const EMPTY: LibrarySnapshot = {
  folders: [],
  recent: [],
  videoCount: 0,
  photoCount: 0,
};

/**
 * Read the library.
 *
 * Always empty for now. The app owns no storage layer yet and the import flow
 * (MVP item 7) is not built, so the library really does hold nothing. The
 * empty states on screen are the true state, not placeholder data.
 *
 * This is the seam the storage layer slots into. Folders, recents and the
 * counts all come out of this one function, so swapping in a real query will
 * not change anything above it.
 *
 * filter is unused so far but stays in the signature: filtering belongs in
 * the query, not in a pass over everything already read into memory.
 */
export async function loadLibrary(
  _filter: MediaFilter,
): Promise<LibrarySnapshot> {
  return EMPTY;
}
