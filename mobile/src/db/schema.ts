import type { DB } from '@op-engineering/op-sqlite';

/**
 * The schema, and how it moves forward.
 *
 * Migrations are tracked with SQLite's own `user_version`, an integer that
 * lives in the database header and that SQLite itself never touches. Each
 * entry in MIGRATIONS brings the file from its index to index + 1, so the
 * array's length is the current schema version. Adding a column later means
 * appending an entry and never editing an old one: an installed app only runs
 * the entries it has not seen.
 *
 * Why "Uncategorised" is not a row in `folders`:
 *
 * The plan calls for imports with no folder to land in a default
 * "Uncategorised". Giving it a real row would make it renameable, deletable
 * and markable private along with every other folder, and every one of those
 * would be a bug to guard against. `folder_id IS NULL` cannot be renamed or
 * deleted, so the invariant holds by construction. The library layer presents
 * it as a folder; the table does not pretend it is one.
 */
const MIGRATIONS: ReadonlyArray<readonly string[]> = [
  // 0 -> 1: Folder and Asset, as the plan document's data model defines them.
  //
  // The two tables reference each other -- a folder names its cover asset, an
  // asset names its folder -- so whichever is created first points at a table
  // that does not exist yet. SQLite permits that: it resolves a foreign key's
  // target when a statement touches the rows, not when the table is declared.
  [
    `CREATE TABLE folders (
       id              TEXT    PRIMARY KEY NOT NULL,
       name            TEXT    NOT NULL,
       cover_asset_id  TEXT             REFERENCES assets (id) ON DELETE SET NULL,
       is_private      INTEGER NOT NULL DEFAULT 0,
       created_at      INTEGER NOT NULL
     )`,

    `CREATE TABLE assets (
       id            TEXT    PRIMARY KEY NOT NULL,
       type          TEXT    NOT NULL CHECK (type IN ('video', 'photo')),
       file_name     TEXT    NOT NULL,
       private_path  TEXT    NOT NULL UNIQUE,
       size          INTEGER,
       duration_ms   INTEGER,
       -- SET NULL, never CASCADE. Deleting a folder is a filing decision, not
       -- a decision to destroy the files in it; its assets fall back to
       -- Uncategorised and the user can delete them deliberately.
       folder_id     TEXT             REFERENCES folders (id) ON DELETE SET NULL,
       imported_at   INTEGER NOT NULL
     )`,

    // The three ways assets get read: by folder, by kind for the filter chips,
    // and newest-first for "Recently added".
    'CREATE INDEX idx_assets_folder ON assets (folder_id)',
    'CREATE INDEX idx_assets_type ON assets (type)',
    'CREATE INDEX idx_assets_imported ON assets (imported_at DESC)',
  ],

  // 1 -> 2: a position column, from a drag-to-rearrange that was tried and
  // taken out again -- it was too fiddly to be worth it on a phone.
  //
  // The column stays. It has already run on installed copies, and taking it
  // away means another migration for no gain the user would see. Nothing
  // writes it, so every row is 0 and listing falls through to imported_at,
  // which is the order the folder had before any of this.
  [
    'ALTER TABLE assets ADD COLUMN position INTEGER NOT NULL DEFAULT 0',
    'CREATE INDEX idx_assets_position ON assets (folder_id, position)',
  ],

  // 2 -> 3: where a video's thumbnail was written.
  //
  // Null until one has been made, which is also how a video that has never
  // had one is found. A video whose frame cannot be decoded stays null and
  // is tried again on the next read -- cheap, and it starts working if a
  // decoder for that format ever arrives.
  ['ALTER TABLE assets ADD COLUMN thumb_path TEXT'],

  // 3 -> 4: a folder inside a folder.
  //
  // Null is the top level, the same way a null folder_id on an asset is
  // Uncategorised. Every existing folder gets null, so a library that has
  // never nested anything reads exactly as it did.
  //
  // SET NULL, to match what deleting a folder does to its assets: deleting a
  // folder is a filing decision, not a decision to destroy what is filed in
  // it, so its subfolders come back up to the top level rather than
  // disappearing with everything inside them.
  //
  // SQLite only allows a REFERENCES clause on an added column when the
  // default is NULL, which this is.
  [
    `ALTER TABLE folders ADD COLUMN parent_id TEXT
       REFERENCES folders (id) ON DELETE SET NULL`,
    'CREATE INDEX idx_folders_parent ON folders (parent_id)',
  ],

  // 4 -> 5: folders kept at the top of the list they are in.
  //
  // When it was pinned, not a flag. That gives the pinned ones an order of
  // their own, and a way to change it: pinning one again moves it back to
  // the front. A flag would have left them in whatever order they happened
  // to be made in, with nothing the user could do about it.
  //
  // Null for everything that exists, so nothing moves until something is
  // pinned.
  ['ALTER TABLE folders ADD COLUMN pinned_at INTEGER'],

  // 5 -> 6: how big a picture is.
  //
  // Read from the file's header, which is cheap, and stored because the
  // one place that needs it needs it for every page at once: a reader that
  // stacks pages has to know how tall each one is before any of them has
  // been opened. Measuring on the way in meant guessing first and
  // correcting after, and guessing wrong for a whole folder is what makes
  // a jump land in the wrong place.
  //
  // Null until measured. Nothing is backfilled by the migration itself:
  // opening a file is not something to do to a whole library inside a
  // transaction.
  [
    'ALTER TABLE assets ADD COLUMN width INTEGER',
    'ALTER TABLE assets ADD COLUMN height INTEGER',
  ],
];

/** The version a fresh or fully migrated database reports. */
export const SCHEMA_VERSION = MIGRATIONS.length;

/**
 * Bring `db` up to SCHEMA_VERSION, applying only what it has not seen.
 *
 * Each step runs inside a transaction together with its own `user_version`
 * bump, so an interrupted migration leaves the file at the previous version
 * rather than half-applied.
 */
export async function migrate(db: DB): Promise<number> {
  const result = await db.execute('PRAGMA user_version');
  const current = Number(result.rows[0]?.user_version ?? 0);

  for (let version = current; version < MIGRATIONS.length; version++) {
    const statements = MIGRATIONS[version];
    if (!statements) continue;

    await db.transaction(async tx => {
      for (const statement of statements) {
        await tx.execute(statement);
      }
      // PRAGMA will not take a bound parameter, so the number is interpolated.
      // It comes from the loop counter, never from outside.
      await tx.execute(`PRAGMA user_version = ${version + 1}`);
    });
  }

  return MIGRATIONS.length;
}
