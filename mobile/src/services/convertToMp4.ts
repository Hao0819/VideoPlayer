import { NativeModules } from 'react-native';
import { exists, getFSInfo, stat, unlink } from '@dr.pogodin/react-native-fs';
import { getAssets, insertAsset, newId, setAssetDuration } from '../db';
import type { Asset } from '../db';
import { MEDIA_DIR } from './importMedia';

type RemuxNative = {
  isTransportStream(path: string): Promise<boolean>;
  convert(inputPath: string, outputPath: string): Promise<{ bytes: number }>;
  cancel(): void;
};

type DurationNative = {
  duration?(sourcePath: string): Promise<number>;
};

/**
 * Optional, like the other native modules: this file reloads on its own while
 * the native side only arrives with a rebuild.
 */
const native = NativeModules.Remux as RemuxNative | undefined;
const probe = NativeModules.VideoThumbnail as DurationNative | undefined;

/** Whether the installed build can convert at all. */
export const canConvert = native !== undefined;

/**
 * Whether a stored file is an MPEG transport stream, judged by its bytes and
 * not by its name: one file in the library is a transport stream called .mp4.
 */
export async function isTransportStream(path: string): Promise<boolean> {
  if (native === undefined) return false;
  try {
    return await native.isTransportStream(path);
  } catch {
    return false;
  }
}

/**
 * The least the mp4 may weigh, as a share of the stream it came from.
 *
 * Writing the same audio and video into an mp4 drops the transport stream's
 * packet headers, so the result is a little smaller -- roughly 90 to 97 %.
 * A copy that stopped early is a tiny fraction of that: the earlier attempt
 * that read ten seconds of a 3.4 GB file produced under a tenth of a percent.
 * 0.75 leaves room for any ordinary file and still catches every truncation
 * seen, and it does not depend on knowing how long the video is, which is the
 * one thing a transport stream does not say.
 */
const MIN_SIZE_SHARE = 0.75;

/** Free space wanted beyond the size of the file, for the mp4's overhead. */
const SPACE_MARGIN = 1.1;

export type ConvertOutcome =
  | { status: 'done'; asset: Asset }
  | { status: 'cancelled' }
  | { status: 'failed'; reason: 'space' | 'unavailable' | 'too-small' | 'no-length' | 'no-config' | 'error'; detail?: string };

let cancelRequested = false;

/** Stops the conversion that is running. Its unfinished file is removed. */
export function cancelConversion(): void {
  cancelRequested = true;
  native?.cancel();
}

/**
 * Write an mp4 copy of a video next to it, in the same folder.
 *
 * The original is never modified, moved or deleted by anything here. The mp4
 * is a new file and a new row; if it does not come out right, the file this
 * function wrote is removed and the row is never written, and the library is
 * exactly as it was. The user decides afterwards whether to delete the
 * original, having played the copy.
 */
export async function convertToMp4(
  assetId: string,
  onProgress: (written: number, expected: number) => void,
): Promise<ConvertOutcome> {
  if (native === undefined) return { status: 'failed', reason: 'unavailable' };

  const [source] = await getAssets([assetId]);
  if (source === undefined) return { status: 'failed', reason: 'unavailable' };

  cancelRequested = false;
  const inputBytes = (await stat(source.privatePath)).size;

  // Before a byte is written: an mp4 about the size of the original has to
  // fit beside it. Running out of room half way would fail late and slowly.
  const { freeSpace } = await getFSInfo();
  if (freeSpace < inputBytes * SPACE_MARGIN) {
    return { status: 'failed', reason: 'space' };
  }

  const destination = `${MEDIA_DIR}/${newId()}.mp4`;
  // What the output should come to, for the progress bar only.
  const expected = inputBytes * 0.93;

  // The native side reports nothing while it works, and a transport stream has
  // no length to compute a percentage from. The file growing is a real
  // measure, so that is what the bar follows.
  const timer = setInterval(() => {
    stat(destination)
      .then(info => onProgress(info.size, expected))
      .catch(() => {
        // Not created yet.
      });
  }, 1000);

  const discard = async () => {
    try {
      if (await exists(destination)) await unlink(destination);
    } catch {
      // Nothing more can be done; it is only ever a file this run created.
    }
  };

  try {
    await native.convert(source.privatePath, destination);
    clearInterval(timer);

    if (cancelRequested) {
      await discard();
      return { status: 'cancelled' };
    }

    const written = (await stat(destination)).size;
    onProgress(written, expected);

    if (written < inputBytes * MIN_SIZE_SHARE) {
      await discard();
      return {
        status: 'failed',
        reason: 'too-small',
        detail: `${written} of ${inputBytes} bytes`,
      };
    }

    // The mp4 has to say how long it is, which is the point of making it.
    let durationMs: number | undefined;
    try {
      durationMs = await probe?.duration?.(destination);
    } catch {
      durationMs = undefined;
    }
    if (durationMs === undefined || !(durationMs > 0)) {
      await discard();
      return { status: 'failed', reason: 'no-length' };
    }

    // When the original did have a length, the copy has to agree with it.
    if (
      source.durationMs !== undefined &&
      Math.abs(durationMs - source.durationMs) > source.durationMs * 0.1
    ) {
      await discard();
      return {
        status: 'failed',
        reason: 'too-small',
        detail: `${durationMs} ms against ${source.durationMs} ms`,
      };
    }

    const asset = await insertAsset({
      type: 'video',
      fileName: `${source.fileName} (mp4)`,
      privatePath: destination,
      size: written,
      durationMs,
      folderId: source.folderId,
      importedAt: Date.now(),
      position: 0,
    });
    await setAssetDuration(asset.id, durationMs);
    return { status: 'done', asset: { ...asset, durationMs } };
  } catch (error) {
    clearInterval(timer);
    await discard();
    if (cancelRequested) return { status: 'cancelled' };
    if ((error as { code?: string } | null)?.code === 'no_config') {
      return { status: 'failed', reason: 'no-config' };
    }
    return {
      status: 'failed',
      reason: 'error',
      detail: error instanceof Error ? error.message : undefined,
    };
  }
}
