/**
 * The two records the plan document specifies, as the rest of the app sees
 * them: camelCase, real booleans, undefined rather than null.
 *
 * The table columns are snake_case and use 0/1 for booleans, because that is
 * what SQLite stores. Translating between the two happens in one place, in the
 * row mappers next to each query, so nothing above this layer has to know.
 */

/** A folder is a label, not a directory. Nothing on disk moves with it. */
export type Folder = {
  /**
   * When this folder was pinned, or undefined when it is not.
   *
   * Pinned folders come first in whatever list they are in, newest pin
   * first, so pinning one again is how it is moved back to the front.
   */
  pinnedAt?: number;
  id: string;
  name: string;
  /**
   * The asset whose thumbnail is the cover. Undefined means "no choice made",
   * and the folder falls back to its first asset.
   */
  coverAssetId?: string;
  isPrivate: boolean;
  /**
   * The folder this one sits in. Undefined is the top level of the library,
   * the same way an asset with no folderId is Uncategorised.
   */
  parentId?: string;
  createdAt: number;
};

/** An imported file. `privatePath` points inside the app's own storage. */
export type Asset = {
  /**
   * The picture's own size in pixels, once something has read it.
   *
   * Undefined until then, and for a video, which is measured by the frame
   * grabber rather than here.
   */
  width?: number;
  height?: number;
  id: string;
  type: 'video' | 'photo';
  fileName: string;
  privatePath: string;
  /** Bytes, as measured after the copy. */
  size?: number;
  /** Videos only. */
  durationMs?: number;
  /** Videos only: a JPEG of one frame, since an Image cannot read an mp4. */
  thumbPath?: string;
  /**
   * Which folder it sits in. Undefined is the "Uncategorised" bucket, which is
   * a real state rather than a real folder; see the note in schema.ts.
   */
  folderId?: string;
  importedAt: number;
};

/** A folder plus what the library grid needs to draw it. */
export type FolderSummary = Folder & {
  /**
   * Items in this folder and in every folder under it. A folder that holds
   * nothing but subfolders would otherwise read as empty, which is the one
   * thing the count must not say.
   */
  itemCount: number;
  /** How many folders sit directly inside this one. */
  childCount: number;
  /** Up to four asset paths for the 2x2 cover collage, newest first. */
  coverPaths: readonly string[];
};

/** A folder with where it sits, for a list that has to show every level. */
export type FolderPath = Folder & {
  /** The names from the top down, joined: "Anime / Season 2". */
  path: string;
  /** 0 at the top level. */
  depth: number;
};

/**
 * What the library's filter chips select. It lives here rather than in the
 * screen because it is part of the query, not part of the view: filtering
 * thousands of rows belongs in SQL, not in a JavaScript array.
 */
export type MediaFilter = 'all' | 'video' | 'photo';
