import { getDatabase, newId } from './database';
import { filterClause } from './assets';
import type { Folder, FolderSummary, MediaFilter } from './types';
import type { Scalar } from '@op-engineering/op-sqlite';

/** How many thumbnails the 2x2 cover collage shows. */
const COVER_SLOTS = 4;

function toFolder(row: Record<string, Scalar>): Folder {
  return {
    id: String(row.id),
    name: String(row.name),
    coverAssetId:
      row.cover_asset_id === null ? undefined : String(row.cover_asset_id),
    // SQLite has no boolean type; the column holds 0 or 1.
    isPrivate: Number(row.is_private) === 1,
    createdAt: Number(row.created_at),
  };
}

export async function createFolder(input: {
  name: string;
  isPrivate?: boolean;
  coverAssetId?: string;
}): Promise<Folder> {
  const db = await getDatabase();
  const folder: Folder = {
    id: newId(),
    name: input.name,
    coverAssetId: input.coverAssetId,
    isPrivate: input.isPrivate ?? false,
    createdAt: Date.now(),
  };

  await db.execute(
    `INSERT INTO folders (id, name, cover_asset_id, is_private, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    [
      folder.id,
      folder.name,
      folder.coverAssetId ?? null,
      folder.isPrivate ? 1 : 0,
      folder.createdAt,
    ],
  );

  return folder;
}

export async function renameFolder(id: string, name: string): Promise<void> {
  const db = await getDatabase();
  await db.execute('UPDATE folders SET name = ? WHERE id = ?', [name, id]);
}

/**
 * Pick the cover. The plan allows "no choice", in which case the folder falls
 * back to its newest asset, so passing null is a real operation rather than a
 * missing value.
 */
export async function setFolderCover(
  id: string,
  assetId: string | null,
): Promise<void> {
  const db = await getDatabase();
  await db.execute('UPDATE folders SET cover_asset_id = ? WHERE id = ?', [
    assetId,
    id,
  ]);
}

/**
 * Delete the folder only. Its assets survive and fall back to Uncategorised,
 * which the schema arranges with ON DELETE SET NULL rather than this function
 * doing it by hand -- that way it holds however the row is deleted.
 */
/**
 * Lock a folder, or unlock it for good.
 *
 * Only a flag. The files are in the app's own storage either way and are not
 * encrypted by this -- what the flag buys is that the folder asks before it
 * opens, and that its contents stay out of the library page.
 */
export async function setFolderPrivate(
  id: string,
  isPrivate: boolean,
): Promise<void> {
  const db = await getDatabase();
  await db.execute('UPDATE folders SET is_private = ? WHERE id = ?', [
    isPrivate ? 1 : 0,
    id,
  ]);
}

export async function deleteFolder(id: string): Promise<void> {
  const db = await getDatabase();
  await db.execute('DELETE FROM folders WHERE id = ?', [id]);
}

export async function listFolders(): Promise<readonly Folder[]> {
  const db = await getDatabase();
  const result = await db.execute('SELECT * FROM folders ORDER BY created_at');
  return result.rows.map(toFolder);
}

/**
 * Every folder with the count and the handful of thumbnails the grid draws.
 *
 * Two queries, not one per folder. The second one is where the window function
 * earns its place: ROW_NUMBER() OVER (PARTITION BY folder_id ...) numbers each
 * folder's assets independently, so filtering to rn <= 4 takes the newest four
 * of every folder in a single pass. The alternative -- a query per folder --
 * is the classic N+1, and it is what makes a gallery list feel slow once there
 * are a few dozen folders.
 *
 * The ordering inside each partition puts the chosen cover first, then falls
 * back to newest. COALESCE is there because `a.id = f.cover_asset_id` is NULL,
 * not 0, when no cover has been chosen.
 */
export async function listFolderSummaries(
  filter: MediaFilter = 'all',
): Promise<readonly FolderSummary[]> {
  const db = await getDatabase();
  const { sql: typeSql, params: typeParams } = filterClause(filter, 'a.type');

  const foldersResult = await db.execute(
    `SELECT f.*, COUNT(a.id) AS item_count
       FROM folders f
       -- The filter belongs in the ON clause, not a WHERE. On a LEFT JOIN a
       -- WHERE would drop folders whose assets all fail the filter, instead
       -- of showing them with a count of zero.
       LEFT JOIN assets a
         ON a.folder_id = f.id${typeSql}
      GROUP BY f.id
      ORDER BY f.created_at`,
    typeParams,
  );

  const coversResult = await db.execute(
    `SELECT folder_id, private_path FROM (
       SELECT a.folder_id,
              -- A video's own file draws nothing; its thumbnail is a frame
              -- out of it. Falling back to the file keeps a video that has
              -- no thumbnail yet in the collage as the empty tile it was.
              COALESCE(a.thumb_path, a.private_path) AS private_path,
              ROW_NUMBER() OVER (
                PARTITION BY a.folder_id
                ORDER BY COALESCE(a.id = f.cover_asset_id, 0) DESC,
                         a.imported_at DESC
              ) AS rn
         FROM assets a
         JOIN folders f ON f.id = a.folder_id
        WHERE 1 = 1${typeSql}
     )
     WHERE rn <= ?`,
    [...typeParams, COVER_SLOTS],
  );

  const covers = new Map<string, string[]>();
  for (const row of coversResult.rows) {
    const key = String(row.folder_id);
    const list = covers.get(key) ?? [];
    list.push(String(row.private_path));
    covers.set(key, list);
  }

  return foldersResult.rows.map(row => ({
    ...toFolder(row),
    itemCount: Number(row.item_count),
    coverPaths: covers.get(String(row.id)) ?? [],
  }));
}

/**
 * How many assets sit outside every folder. Uncategorised is shown as a folder
 * but stored as the absence of one, so its count cannot come from the join
 * above and is asked for separately.
 */
export async function countUncategorised(
  filter: MediaFilter = 'all',
): Promise<number> {
  const db = await getDatabase();
  const { sql: typeSql, params: typeParams } = filterClause(filter);
  const result = await db.execute(
    `SELECT COUNT(*) AS n FROM assets WHERE folder_id IS NULL${typeSql}`,
    typeParams,
  );
  return Number(result.rows[0]?.n ?? 0);
}
