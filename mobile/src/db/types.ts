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
  id: string;
  name: string;
  /**
   * The asset whose thumbnail is the cover. Undefined means "no choice made",
   * and the folder falls back to its first asset.
   */
  coverAssetId?: string;
  isPrivate: boolean;
  createdAt: number;
};

/** An imported file. `privatePath` points inside the app's own storage. */
export type Asset = {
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
  itemCount: number;
  /** Up to four asset paths for the 2x2 cover collage, newest first. */
  coverPaths: readonly string[];
};

/**
 * What the library's filter chips select. It lives here rather than in the
 * screen because it is part of the query, not part of the view: filtering
 * thousands of rows belongs in SQL, not in a JavaScript array.
 */
export type MediaFilter = 'all' | 'video' | 'photo';
