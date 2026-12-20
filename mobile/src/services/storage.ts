import {
  DocumentDirectoryPath,
  exists,
  readDir,
  stat,
  unlink,
} from '@dr.pogodin/react-native-fs';
import { listAssetFiles } from '../db';
import { MEDIA_DIR } from './importMedia';

/** Where unpacking a shared zip puts its contents before the import copies them. */
const UNPACK_DIR = `${DocumentDirectoryPath}/unzip`;
/** Video thumbnails, one jpg per asset id. */
const THUMB_DIR = `${MEDIA_DIR}/thumbs`;
/** Keyframe indexes for transport streams, one per media file. */
const INDEX_DIR = `${DocumentDirectoryPath}/tsindex`;

export type Reclaimed = {
  /** How much was freed. */
  bytes: number;
  /** How many files went. */
  files: number;
};

/**
 * Delete what the app left behind, and say how much that was.
 *
 * Three things accumulate, none of which anything points at:
 *
 *  - `unzip`, where a shared archive is unpacked before the import copies
 *    what came out. The import clears it when it finishes, so what is left
 *    here is from a run that was stopped or that the system killed -- and it
 *    is a whole second copy of an archive's contents, so it is the one that
 *    actually costs anything.
 *  - thumbnails whose asset is gone. Deleting an item unlinked the video and
 *    dropped the row but never the jpg beside it.
 *  - keyframe indexes for transport streams that are no longer here.
 *
 * **It never touches a file an asset row names.** The sweep reads the rows
 * first and keeps everything they point at; anything it cannot list, it
 * leaves alone rather than guessing. A media file is only ever deleted by
 * deleteAssets, when the user asks for that item to go.
 *
 * Failures are counted as "not reclaimed" and nothing else: a sweep is
 * housekeeping, and it must never be the reason something else fails.
 */
export async function reclaimSpace(): Promise<Reclaimed> {
  const assets = await listAssetFiles();
  const liveThumbs = new Set<string>();
  const liveIndexes = new Set<string>();
  for (const asset of assets) {
    if (asset.thumbPath !== undefined) liveThumbs.add(basename(asset.thumbPath));
    liveIndexes.add(`${basename(asset.privatePath)}.idx`);
  }

  let bytes = 0;
  let files = 0;

  // Everything, in a directory nothing keeps anything in.
  const unpacked = await sweep(UNPACK_DIR, () => true);
  bytes += unpacked.bytes;
  files += unpacked.files;

  const thumbs = await sweep(THUMB_DIR, name => !liveThumbs.has(name));
  bytes += thumbs.bytes;
  files += thumbs.files;

  const indexes = await sweep(INDEX_DIR, name => !liveIndexes.has(name));
  bytes += indexes.bytes;
  files += indexes.files;

  return { bytes, files };
}

/** Delete the entries of one directory that [doomed] agrees to, recursively. */
async function sweep(
  dir: string,
  doomed: (name: string) => boolean,
): Promise<Reclaimed> {
  let bytes = 0;
  let files = 0;
  let entries;
  try {
    if (!(await exists(dir))) return { bytes, files };
    entries = await readDir(dir);
  } catch {
    return { bytes, files };
  }

  for (const entry of entries) {
    if (!doomed(entry.name)) continue;
    try {
      // A directory's own size is not what it holds, so its contents are
      // measured before it goes. unlink removes a directory and everything
      // in it, which is why the measuring has to come first.
      if (entry.isDirectory()) {
        const inside = await sweep(entry.path, () => true);
        bytes += inside.bytes;
        files += inside.files;
        await unlink(entry.path);
      } else {
        bytes += await sizeOf(entry.path);
        await unlink(entry.path);
        files++;
      }
    } catch {
      // Still there, and it will be offered again next time.
    }
  }
  return { bytes, files };
}

async function sizeOf(path: string): Promise<number> {
  try {
    return Number((await stat(path)).size);
  } catch {
    return 0;
  }
}

function basename(path: string): string {
  return path.split('/').pop() ?? path;
}

/** The files one asset owns besides its media file: its thumbnail and index. */
export function sidecarsOf(privatePath: string, thumbPath?: string): string[] {
  const sidecars = [`${INDEX_DIR}/${basename(privatePath)}.idx`];
  if (thumbPath !== undefined) sidecars.push(thumbPath);
  return sidecars;
}
