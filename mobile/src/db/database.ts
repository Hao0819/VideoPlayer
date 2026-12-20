import { open, type DB } from '@op-engineering/op-sqlite';
import { SCHEMA_VERSION, migrate } from './schema';

/**
 * The database file. op-sqlite puts it in the app's own storage, which is the
 * same place the plan document picks for imported files: invisible to other
 * apps and to the gallery, and removed when the app is uninstalled.
 */
const DATABASE_NAME = 'media.sqlite';

let handle: DB | null = null;
let opening: Promise<DB> | null = null;

/**
 * Open the database, run any pending migrations, and hand back the connection.
 *
 * Callers do not have to coordinate: the in-flight promise is cached, so two
 * screens mounting at once share one open and one migration rather than
 * racing. The resolved handle is cached after that, making later calls free.
 */
export async function getDatabase(): Promise<DB> {
  if (handle) return handle;
  if (opening) return opening;

  opening = (async () => {
    const db = open({ name: DATABASE_NAME });

    // SQLite ships with foreign keys OFF, and the setting is per connection,
    // not per file -- so it has to be set on every open or the ON DELETE SET
    // NULL clauses in the schema are decorative. It also cannot be changed
    // inside a transaction, which is why it runs before migrate().
    await db.execute('PRAGMA foreign_keys = ON');

    // WAL lets a read run while a write is in progress. The import flow writes
    // one row per file while the library is on screen reading, so the default
    // journal would make them wait on each other.
    await db.execute('PRAGMA journal_mode = WAL');

    // With WAL, FULL -- the default -- flushes the disk's own cache on every
    // commit. The import writes a row per file and commits each one on its
    // own, so an archive of three hundred pictures asked the flash for three
    // hundred flushes, for rows totalling a few tens of kilobytes.
    //
    // NORMAL leaves the flush to the checkpoint. What it gives up is the most
    // recent commits in a power cut or a kernel panic; an app that crashes or
    // is killed loses nothing, because the WAL is already written by then.
    // The cost of that is an import's last few rows, whose files are still on
    // disk and can be imported again. It is the setting a phone database is
    // meant to run on, and SQLite's own documentation says so.
    await db.execute('PRAGMA synchronous = NORMAL');

    await migrate(db);

    handle = db;
    return db;
  })();

  try {
    return await opening;
  } catch (error) {
    // A failed open must not be cached, or every later call replays the same
    // failure against a connection that was never established.
    opening = null;
    handle = null;
    throw error;
  }
}

/** Close the connection. For tests and for resetting after a failure. */
export function closeDatabase(): void {
  handle?.close();
  handle = null;
  opening = null;
}

/** What the app expects the schema version to be, for diagnostics. */
export { SCHEMA_VERSION };

/**
 * Local ids. These never leave the device and never meet another id space, so
 * a timestamp with a random suffix is enough: sortable by creation, and short
 * enough to read in a log.
 */
export function newId(): string {
  const stamp = Date.now().toString(36);
  const salt = Math.random().toString(36).slice(2, 10);
  return `${stamp}-${salt}`;
}
