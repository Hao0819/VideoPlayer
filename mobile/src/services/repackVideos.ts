import { NativeModules } from 'react-native';
import { stat, unlink } from '@dr.pogodin/react-native-fs';
import { setAssetDuration, setAssetFile } from '../db';
import type { Asset } from '../db';

type RepackResult = {
  changed: boolean;
  path?: string;
  size?: number;
  durationMs?: number;
};

type RepackNative = {
  toMp4(sourcePath: string, destPath: string): Promise<RepackResult>;
};

/**
 * Optional, like the other native helpers: this file reloads on its own while
 * the native side only arrives with a rebuild. Missing, transport streams
 * stay as they are and keep seeking slowly.
 */
const native = NativeModules.Repack as RepackNative | undefined;

/**
 * One at a time.
 *
 * Unlike a thumbnail this reads and writes the whole file, so a folder of
 * them would otherwise hold up the read that triggered it for a long time.
 * What is left is picked up the next time the folder is opened.
 */
const PER_PASS = 1;

/**
 * Files this gave up on, for as long as the app is running.
 *
 * Without it one video that cannot be rewritten -- mp4 holding no AC3 audio
 * is the real case -- would be picked again on every read of its folder, and
 * with a budget of one file per pass it would sit at the front of the queue
 * forever and nothing behind it would ever get a turn. Held in memory rather
 * than on disk on purpose: a reload tries again, which is what should happen
 * after a rebuild that supports more.
 */
const refused = new Set<string>();

/** Strip a trailing extension, if the name has a short one, and add .mp4. */
function mp4PathFor(privatePath: string): string {
  const stem = privatePath.replace(/\.[A-Za-z0-9]{1,5}$/, '');
  return `${stem}.mp4`;
}

/**
 * Move one video into an mp4 container, if it is a transport stream.
 *
 * The order matters. The row is pointed at the new file before the old one
 * is deleted, so a process killed in between leaves a row that still has a
 * file -- the mp4 -- rather than one pointing at nothing. The cost of the
 * other order is an orphaned transport stream; the cost of this one is a
 * broken row, so this one wins.
 */
async function repackOne(asset: Asset): Promise<boolean> {
  if (native === undefined) return false;

  const destination = mp4PathFor(asset.privatePath);
  if (destination === asset.privatePath) return false;

  try {
    const result = await native.toMp4(asset.privatePath, destination);
    if (!result.changed || result.path === undefined) return false;

    const source = asset.privatePath;

    // The native side measures the file it just closed. Asking the
    // filesystem is the fallback rather than writing a zero, which would read
    // as a real answer and be wrong.
    const size =
      result.size ?? (await stat(result.path)).size;

    await setAssetFile(asset.id, result.path, size);
    if (result.durationMs !== undefined) {
      await setAssetDuration(asset.id, result.durationMs);
    }

    try {
      await unlink(source);
    } catch {
      // The row already points at the mp4, so a transport stream left behind
      // is wasted space and nothing worse. Deleting it is retried by nobody,
      // which is the right trade against touching a row that is now correct.
    }
    return true;
  } catch {
    // Either mp4 cannot hold one of its tracks, or the file would not read.
    // The row still points at the original, which still plays and only seeks
    // slowly, so this is a file left alone rather than a file lost.
    refused.add(asset.id);
    return false;
  }
}

/**
 * Rewrite the transport streams among these, a file at a time.
 *
 * Returns how many rows changed, so a caller that has already drawn the
 * folder knows whether it is worth reading again -- the length appears and
 * the file behind the tile is a different one.
 *
 * A file whose name already ends in .mp4 is ruled out without touching the
 * disk, so this is safe to call on every read: it stops finding work once
 * there is none.
 */
export async function ensureRepacked(
  assets: readonly Asset[],
): Promise<number> {
  if (native === undefined) return 0;

  // Filtered before the budget is applied, not after. A folder whose first
  // video is already an mp4 would otherwise spend the whole pass confirming
  // that and never reach the transport stream below it.
  const videos = assets
    .filter(
      asset =>
        asset.type === 'video' &&
        !refused.has(asset.id) &&
        mp4PathFor(asset.privatePath) !== asset.privatePath,
    )
    .slice(0, PER_PASS);

  let changed = 0;
  for (const asset of videos) {
    if (await repackOne(asset)) changed++;
  }
  return changed;
}

/** Whether a rewrite can be attempted at all; false on an older build. */
export const canRepack = native !== undefined;

/**
 * Rewrite a file that has just been copied in, before any row mentions it.
 *
 * Returns the path and facts to record, which are the ones handed in when
 * nothing was rewritten. Nothing is deleted here that was not written here.
 */
export async function repackImported(
  privatePath: string,
  size: number,
): Promise<{ privatePath: string; size: number; durationMs?: number }> {
  if (native === undefined) return { privatePath, size };

  const destination = mp4PathFor(privatePath);
  if (destination === privatePath) return { privatePath, size };

  try {
    const result = await native.toMp4(privatePath, destination);
    if (!result.changed || result.path === undefined) {
      return { privatePath, size };
    }

    try {
      await unlink(privatePath);
    } catch {
      // Space, not correctness: the row about to be written names the mp4.
    }
    return {
      privatePath: result.path,
      size: result.size ?? size,
      durationMs: result.durationMs,
    };
  } catch {
    // Keep the copy that is already verified. It plays; it just seeks slowly.
    return { privatePath, size };
  }
}
