import { getDatabase, newId } from './database';
import type { Asset, MediaFilter } from './types';
import type { Scalar } from '@op-engineering/op-sqlite';

/**
 * Turn a filter into a SQL fragment plus its parameters.
 *
 * Returned as a fragment rather than interpolated at the call site so the
 * value never reaches the query string: 'video' and 'photo' are ours, but
 * keeping the discipline here means a filter read from storage or a route
 * param later cannot change the shape of the statement.
 */
export function filterClause(
  filter: MediaFilter,
  column = 'type',
): { sql: string; params: Scalar[] } {
  if (filter === 'all') return { sql: '', params: [] };
  return { sql: ` AND ${column} = ?`, params: [filter] };
}

/** Read one row back into the shape the app uses. */
function toAsset(row: Record<string, Scalar>): Asset {
  return {
    id: String(row.id),
    type: row.type === 'video' ? 'video' : 'photo',
    fileName: String(row.file_name),
    privatePath: String(row.private_path),
    size: row.size === null ? undefined : Number(row.size),
    durationMs: row.duration_ms === null ? undefined : Number(row.duration_ms),
    folderId: row.folder_id === null ? undefined : String(row.folder_id),
    importedAt: Number(row.imported_at),
  };
}

/**
 * Record a file that has already been copied into private storage.
 *
 * This is deliberately the last step of an import, not the first: a row here
 * claims the file exists, so it is written only once the copy has been
 * verified. `private_path` is UNIQUE, which makes a retried import fail loudly
 * instead of silently listing the same file twice.
 */
export async function insertAsset(input: {
  type: 'video' | 'photo';
  fileName: string;
  privatePath: string;
  size?: number;
  durationMs?: number;
  folderId?: string;
}): Promise<Asset> {
  const db = await getDatabase();
  const asset: Asset = {
    id: newId(),
    type: input.type,
    fileName: input.fileName,
    privatePath: input.privatePath,
    size: input.size,
    durationMs: input.durationMs,
    folderId: input.folderId,
    importedAt: Date.now(),
  };

  await db.execute(
    `INSERT INTO assets
       (id, type, file_name, private_path, size, duration_ms, folder_id, imported_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      asset.id,
      asset.type,
      asset.fileName,
      asset.privatePath,
      asset.size ?? null,
      asset.durationMs ?? null,
      asset.folderId ?? null,
      asset.importedAt,
    ],
  );

  return asset;
}

/**
 * Refile assets. Nothing on disk moves: a folder is a label, so this only
 * rewrites folder_id, exactly as the plan document specifies.
 *
 * `null` sends them to Uncategorised.
 */
export async function moveAssets(
  assetIds: readonly string[],
  folderId: string | null,
): Promise<number> {
  if (assetIds.length === 0) return 0;
  const db = await getDatabase();

  // One placeholder per id. Building the list from assetIds.length keeps the
  // ids as bound parameters; only the number of '?' depends on the input.
  const placeholders = assetIds.map(() => '?').join(', ');
  const result = await db.execute(
    `UPDATE assets SET folder_id = ? WHERE id IN (${placeholders})`,
    [folderId, ...assetIds],
  );

  return result.rowsAffected;
}

/**
 * Assets in one folder, newest first. `folderId` of null means Uncategorised,
 * which is why the comparison is written two ways: `= ?` never matches NULL in
 * SQL, not even against NULL.
 */
export async function listAssets(options: {
  folderId: string | null;
  filter?: MediaFilter;
  limit?: number;
  offset?: number;
}): Promise<readonly Asset[]> {
  const db = await getDatabase();
  const { sql: typeSql, params: typeParams } = filterClause(
    options.filter ?? 'all',
  );

  const folderSql =
    options.folderId === null ? 'folder_id IS NULL' : 'folder_id = ?';
  const folderParams: Scalar[] =
    options.folderId === null ? [] : [options.folderId];

  const result = await db.execute(
    `SELECT * FROM assets
      WHERE ${folderSql}${typeSql}
      ORDER BY position ASC, imported_at DESC
      LIMIT ? OFFSET ?`,
    [
      ...folderParams,
      ...typeParams,
      options.limit ?? 100,
      options.offset ?? 0,
    ],
  );

  return result.rows.map(toAsset);
}

/**
 * Write a hand-arranged order across a folder's assets.
 *
 * Positions start at 1, leaving 0 to mean "never placed": anything imported
 * or moved in later keeps its 0 and sorts above all of these, which is where
 * a new arrival goes.
 *
 * One transaction. A half-written order is a shuffled folder, which looks
 * like data loss even though nothing is lost.
 */
export async function setAssetPositions(
  orderedIds: readonly string[],
): Promise<void> {
  if (orderedIds.length === 0) return;
  const db = await getDatabase();
  await db.transaction(async tx => {
    for (let i = 0; i < orderedIds.length; i++) {
      await tx.execute('UPDATE assets SET position = ? WHERE id = ?', [
        i + 1,
        orderedIds[i] as string,
      ]);
    }
  });
}

/** The newest imports across every folder, for "Recently added". */
export async function listRecent(limit = 20): Promise<readonly Asset[]> {
  const db = await getDatabase();
  const result = await db.execute(
    'SELECT * FROM assets ORDER BY imported_at DESC LIMIT ?',
    [limit],
  );
  return result.rows.map(toAsset);
}

/**
 * How many of each kind there are, for the counts under the library title.
 *
 * One grouped query rather than two COUNT(*)s, and certainly rather than
 * loading the rows and counting them in JavaScript -- the whole reason the
 * records are in SQLite.
 */
export async function countByType(): Promise<{
  videoCount: number;
  photoCount: number;
}> {
  const db = await getDatabase();
  const result = await db.execute(
    'SELECT type, COUNT(*) AS n FROM assets GROUP BY type',
  );

  let videoCount = 0;
  let photoCount = 0;
  for (const row of result.rows) {
    if (row.type === 'video') videoCount = Number(row.n);
    if (row.type === 'photo') photoCount = Number(row.n);
  }
  return { videoCount, photoCount };
}

/**
 * The same counts, for one folder. `null` means Uncategorised.
 *
 * A separate function rather than counting the rows listAssets returned,
 * because that list is paged: it would report the page's makeup, not the
 * folder's.
 */
/**
 * Look assets up by id, in the order the ids were given.
 *
 * The caller needs each one's private_path to touch the file, and the order
 * matters because a report lists them back in the order they were picked.
 */
export async function getAssets(
  assetIds: readonly string[],
): Promise<readonly Asset[]> {
  if (assetIds.length === 0) return [];
  const db = await getDatabase();
  const placeholders = assetIds.map(() => '?').join(', ');
  const result = await db.execute(
    `SELECT * FROM assets WHERE id IN (${placeholders})`,
    [...assetIds],
  );
  const byId = new Map(result.rows.map(row => [String(row.id), toAsset(row)]));
  return assetIds
    .map(id => byId.get(id))
    .filter((asset): asset is Asset => asset !== undefined);
}

/**
 * Remove the rows. The files are the caller's to delete first: a row with no
 * file is invisible, while a file with no row is invisible and still takes up
 * the space, so the file goes first and the row only once it is gone.
 *
 * A folder whose cover is one of these is left pointing at nothing by the
 * ON DELETE SET NULL on cover_asset_id, and falls back to its newest item.
 */
export async function deleteAssets(
  assetIds: readonly string[],
): Promise<number> {
  if (assetIds.length === 0) return 0;
  const db = await getDatabase();
  const placeholders = assetIds.map(() => '?').join(', ');
  const result = await db.execute(
    `DELETE FROM assets WHERE id IN (${placeholders})`,
    [...assetIds],
  );
  return result.rowsAffected ?? 0;
}

export async function countByTypeInFolder(
  folderId: string | null,
): Promise<{ videoCount: number; photoCount: number }> {
  const db = await getDatabase();
  const folderSql =
    folderId === null ? 'folder_id IS NULL' : 'folder_id = ?';
  const result = await db.execute(
    `SELECT type, COUNT(*) AS n FROM assets
      WHERE ${folderSql}
      GROUP BY type`,
    folderId === null ? [] : [folderId],
  );

  let videoCount = 0;
  let photoCount = 0;
  for (const row of result.rows) {
    if (row.type === 'video') videoCount = Number(row.n);
    if (row.type === 'photo') photoCount = Number(row.n);
  }
  return { videoCount, photoCount };
}
