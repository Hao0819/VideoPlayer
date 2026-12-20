import { getDatabase, newId } from './database';
import { filterClause } from './assets';
import type { Folder, FolderPath, FolderSummary, MediaFilter } from './types';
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
    parentId: row.parent_id == null ? undefined : String(row.parent_id),
    pinnedAt: row.pinned_at == null ? undefined : Number(row.pinned_at),
    createdAt: Number(row.created_at),
  };
}

export async function createFolder(input: {
  name: string;
  isPrivate?: boolean;
  coverAssetId?: string;
  /** Leave out for the top level of the library. */
  parentId?: string | null;
}): Promise<Folder> {
  const db = await getDatabase();
  const folder: Folder = {
    id: newId(),
    name: input.name,
    coverAssetId: input.coverAssetId,
    isPrivate: input.isPrivate ?? false,
    parentId: input.parentId ?? undefined,
    createdAt: Date.now(),
  };

  await db.execute(
    `INSERT INTO folders (id, name, cover_asset_id, is_private, parent_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      folder.id,
      folder.name,
      folder.coverAssetId ?? null,
      folder.isPrivate ? 1 : 0,
      folder.parentId ?? null,
      folder.createdAt,
    ],
  );

  return folder;
}

/**
 * Put a folder inside another, or back at the top level with null.
 *
 * Refuses to put a folder inside itself or inside one of its own
 * descendants. That would cut the branch off from the top level -- it would
 * still be in the table, reachable from nothing, and the recursive reads
 * below would walk it in a circle. The check walks up from the destination:
 * if this folder is anywhere above it, the move is the cycle.
 */
/**
 * The folder of this name directly inside [parentId], if there is one.
 *
 * So that importing the same archive twice adds to the folders it made the
 * first time instead of building a second set beside them. Matched on the
 * exact name: two folders a person made and called nearly the same thing are
 * two folders, and an import is in no position to decide otherwise.
 */
export async function findFolderByName(
  parentId: string | null,
  name: string,
): Promise<Folder | null> {
  const db = await getDatabase();
  const result = await db.execute(
    `SELECT * FROM folders
      WHERE name = ? AND parent_id IS ${parentId === null ? 'NULL' : '?'}
      LIMIT 1`,
    parentId === null ? [name] : [name, parentId],
  );
  const row = result.rows[0];
  return row === undefined ? null : toFolder(row);
}

export async function setFolderParent(
  id: string,
  parentId: string | null,
): Promise<void> {
  if (parentId === id) throw new Error('a folder cannot hold itself');
  const db = await getDatabase();

  if (parentId !== null) {
    const above = await db.execute(
      `WITH RECURSIVE up(id, parent_id) AS (
         SELECT id, parent_id FROM folders WHERE id = ?
         UNION
         SELECT f.id, f.parent_id FROM folders f JOIN up ON f.id = up.parent_id
       )
       SELECT 1 AS hit FROM up WHERE id = ?`,
      [parentId, id],
    );
    if (above.rows.length > 0) throw new Error('a folder cannot hold itself');
  }

  await db.execute('UPDATE folders SET parent_id = ? WHERE id = ?', [
    parentId,
    id,
  ]);
}

/**
 * Pin a folder to the top of the list it is in, or let it back down.
 *
 * The moment is stored rather than a flag, so pinning a folder that is
 * already pinned moves it to the front of the pinned ones. That is the only
 * way the user has of ordering them, and it costs nothing to allow.
 */
/** One folder's own row, for a screen that is already inside it. */
export async function getFolder(id: string): Promise<Folder | null> {
  const db = await getDatabase();
  const result = await db.execute('SELECT * FROM folders WHERE id = ?', [id]);
  const row = result.rows[0];
  return row === undefined ? null : toFolder(row);
}

export async function setFolderPinned(
  id: string,
  pinned: boolean,
): Promise<void> {
  const db = await getDatabase();
  await db.execute('UPDATE folders SET pinned_at = ? WHERE id = ?', [
    pinned ? Date.now() : null,
    id,
  ]);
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
  const result = await db.execute(
    // Pinned first, newest pin first. NULLs last whichever way the column
    // is sorted, so the test comes before it.
    `SELECT * FROM folders
      ORDER BY pinned_at IS NULL, pinned_at DESC, created_at`,
  );
  return result.rows.map(toFolder);
}

/**
 * Every folder, each with the names above it joined into a path.
 *
 * For the lists that have to offer every folder at once, where a bare name
 * is not enough: two folders called "Season 1" under different parents are
 * the same word twice. Ordered by path, so a folder is followed by what is
 * inside it.
 *
 * A folder orphaned by a parent that is no longer there cannot happen -- the
 * column is SET NULL on delete, which lifts it to the top level -- so
 * starting from the top level reaches everything.
 */
export async function listFolderTree(): Promise<readonly FolderPath[]> {
  const db = await getDatabase();
  const result = await db.execute(
    `WITH RECURSIVE tree(id, path, depth) AS (
       SELECT id, name, 0 FROM folders WHERE parent_id IS NULL
       UNION
       SELECT f.id, t.path || ' / ' || f.name, t.depth + 1
         FROM folders f JOIN tree t ON f.parent_id = t.id
     )
     SELECT f.*, t.path AS path, t.depth AS depth
       FROM folders f JOIN tree t ON t.id = f.id
      ORDER BY t.path`,
  );
  return result.rows.map(row => ({
    ...toFolder(row),
    path: String(row.path),
    depth: Number(row.depth),
  }));
}

/**
 * The folders directly inside [parentId] -- null for the top level -- each
 * with what the grid draws it with.
 *
 * Counts and covers reach down the whole branch, not just the folder itself.
 * A folder whose contents are all in subfolders holds plenty and would
 * otherwise show "0 items" over four blank tiles. `descendants` is the
 * recursive CTE that does it: it pairs every folder at this level with
 * itself and with everything under it, so one pass answers for all of them.
 *
 * UNION rather than UNION ALL. setFolderParent will not create a loop, so
 * there should be none to walk -- but a recursive CTE that meets one with
 * UNION ALL never finishes, and a library that will not open is far worse
 * than a duplicate row discarded.
 *
 * Two queries, not one per folder. The second one is where the window
 * function earns its place: ROW_NUMBER() OVER (PARTITION BY ...) numbers
 * each branch's assets independently, so filtering to rn <= 4 takes the
 * newest four of every folder in a single pass. The alternative -- a query
 * per folder -- is the classic N+1, and it is what makes a gallery list feel
 * slow once there are a few dozen folders.
 *
 * The ordering inside each partition puts the chosen cover first, then falls
 * back to newest. The cover that counts is the one chosen on the folder at
 * this level, which is why the join is on `d.root` rather than on the folder
 * the asset is actually in. COALESCE is there because
 * `a.id = f.cover_asset_id` is NULL, not 0, when no cover has been chosen.
 */
export async function listFolderSummaries(
  filter: MediaFilter = 'all',
  parentId: string | null = null,
): Promise<readonly FolderSummary[]> {
  const db = await getDatabase();
  const { sql: typeSql, params: typeParams } = filterClause(filter, 'a.type');
  const parentSql = parentId === null ? 'parent_id IS NULL' : 'parent_id = ?';
  const parentParams: Scalar[] = parentId === null ? [] : [parentId];

  // A locked folder is not walked into. Counting its items into the folder
  // above it, and drawing its thumbnails on that folder's cover, would put
  // the contents of a locked folder on the library page -- which is the one
  // thing locking it is for. It still appears in its parent as a row of its
  // own, with a lock instead of a count.
  // branch_at is which of the root's own subfolders an item sits under,
  // carried down unchanged however deep it goes, and 0 for whatever is
  // directly in the root. It is what puts a cover together in the order a
  // person reading the folder would: the folder's own pictures, then the
  // first subfolder's, then the second's -- rather than the newest from
  // anywhere in the branch, which for a folder of folders meant its cover
  // came from whichever subfolder was filled most recently.
  const branch = `WITH RECURSIVE descendants(root, id, branch_at) AS (
       SELECT id, id, 0 FROM folders WHERE ${parentSql}
       UNION
       SELECT d.root, f.id,
              CASE WHEN d.id = d.root THEN f.created_at ELSE d.branch_at END
         FROM folders f
         JOIN descendants d ON f.parent_id = d.id
        WHERE f.is_private = 0
     )`;

  const foldersResult = await db.execute(
    `${branch}
     SELECT f.*,
            (SELECT COUNT(*)
               FROM assets a
               JOIN descendants d ON d.id = a.folder_id
              WHERE d.root = f.id${typeSql}) AS item_count,
            (SELECT COUNT(*) FROM folders c WHERE c.parent_id = f.id)
              AS child_count
       FROM folders f
      WHERE f.${parentSql}
      ORDER BY f.pinned_at IS NULL, f.pinned_at DESC, f.created_at`,
    [...parentParams, ...typeParams, ...parentParams],
  );

  const coversResult = await db.execute(
    `${branch}
     SELECT root, private_path FROM (
       SELECT d.root AS root,
              -- A video's own file draws nothing; its thumbnail is a frame
              -- out of it. Falling back to the file keeps a video that has
              -- no thumbnail yet in the collage as the empty tile it was.
              COALESCE(a.thumb_path, a.private_path) AS private_path,
              ROW_NUMBER() OVER (
                PARTITION BY d.root
                -- The cover someone picked for this very folder wins
                -- outright. Then subfolder by subfolder, in the order they
                -- were made; inside each, the cover picked for it, then its
                -- newest. So a folder holding only folders shows the first
                -- one's cover, which is what it looks like from the inside.
                ORDER BY COALESCE(a.id = f.cover_asset_id, 0) DESC,
                         d.branch_at,
                         COALESCE(a.id = owner.cover_asset_id, 0) DESC,
                         a.imported_at DESC
              ) AS rn
         FROM assets a
         JOIN descendants d ON d.id = a.folder_id
         JOIN folders f ON f.id = d.root
         JOIN folders owner ON owner.id = a.folder_id
        WHERE 1 = 1${typeSql}
     )
     WHERE rn <= ?`,
    [...parentParams, ...typeParams, COVER_SLOTS],
  );

  const covers = new Map<string, string[]>();
  for (const row of coversResult.rows) {
    const key = String(row.root);
    const list = covers.get(key) ?? [];
    list.push(String(row.private_path));
    covers.set(key, list);
  }

  return foldersResult.rows.map(row => ({
    ...toFolder(row),
    itemCount: Number(row.item_count),
    childCount: Number(row.child_count),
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
