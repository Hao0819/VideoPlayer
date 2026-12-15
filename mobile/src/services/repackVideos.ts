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
 * Videos there is nothing more to do about, for as long as the app runs.
 *
 * Two kinds end up here: files that are not transport streams, and files that
 * are but could not be rewritten -- mp4 holding no AC3 audio being the real
 * case. Only the native side can tell a candidate from the rest, and it does
 * that by reading the head of the file, so without this every ordinary mp4 in
 * a folder would be read again on every visit, and one that cannot be
 * rewritten would sit at the front of the queue forever.
 *
 * In memory rather than on disk on purpose: a reload tries everything again,
 * which is what should happen after a rebuild that handles more.
 */
const settled = new Set<string>();

/**
 * Where the mp4 goes.
 *
 * Normally the same name with the extension replaced. A file already called
 * .mp4 that is not one -- a transport stream behind a PNG header arrived in
 * this library named exactly that -- would otherwise name itself as its own
 * destination, and the rewrite would be asked to read and write one file at
 * once. Those get a distinct name instead. Writing somewhere temporary and
 * renaming afterwards was the other option and is worse: it needs a second
 * write to the row, and a process killed between the two leaves the row
 * pointing at a path that has just been renamed away.
 */
function mp4PathFor(privatePath: string): string {
  const stem = privatePath.replace(/\.[A-Za-z0-9]{1,5}$/, '');
  const target = `${stem}.mp4`;
  return target === privatePath ? `${stem}-repacked.mp4` : target;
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

  try {
    const result = await native.toMp4(
      asset.privatePath,
      mp4PathFor(asset.privatePath),
    );
    if (!result.changed || result.path === undefined) {
      // Not a transport stream. Nothing is wrong with it and nothing here
      // will ever change that, so it is not read again this run.
      settled.add(asset.id);
      return false;
    }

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
    settled.add(asset.id);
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
 * Safe to call on every read: a video is only ever looked at once per run,
 * so this stops finding work, and stops costing anything, once there is none.
 */
export async function ensureRepacked(
  assets: readonly Asset[],
): Promise<number> {
  if (native === undefined) return 0;

  // Whether a file is a candidate is a question only the native side can
  // answer, so this walks the folder until it finds one rather than filtering
  // first. Ruling one out costs a single short read and is remembered, so the
  // walk gets shorter every pass and stops costing anything once every video
  // here has been looked at.
  const videos = assets.filter(
    asset => asset.type === 'video' && !settled.has(asset.id),
  );

  let changed = 0;
  for (const asset of videos) {
    if (await repackOne(asset)) {
      changed++;
      if (changed >= PER_PASS) break;
    }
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

  try {
    const result = await native.toMp4(privatePath, mp4PathFor(privatePath));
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
