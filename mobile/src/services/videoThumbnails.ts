import { NativeModules } from 'react-native';
import { setAssetDuration, setAssetThumb } from '../db';
import type { Asset } from '../db';
import { MEDIA_DIR } from './importMedia';

type CreateResult = {
  path: string;
  durationMs?: number;
};

type VideoThumbnailNative = {
  create(
    sourcePath: string,
    destPath: string,
    maxSize: number,
  ): Promise<CreateResult | string>;
  duration?(sourcePath: string): Promise<number>;
};

/**
 * Optional, like the orientation module: this file reloads on its own while
 * the native side only arrives with a rebuild. Missing, videos keep showing
 * the empty tile they showed before.
 */
const native = NativeModules.VideoThumbnail as
  | VideoThumbnailNative
  | undefined;

const THUMB_DIR = `${MEDIA_DIR}/thumbs`;

/** Longest edge. A grid cell is a third of a phone's width; this is ample. */
const MAX_SIZE = 480;

/**
 * How many to work through in one pass.
 *
 * Decoding a frame is not free, and a folder of hundreds of videos that have
 * never had one would otherwise hold up the first read of it. What is left
 * is picked up by the next read, so a big folder fills in over a few visits
 * rather than stalling once.
 */
const PER_PASS = 24;

/**
 * A thumbnail, and the length of the video, from one pass over the file.
 *
 * The length is not read from the gallery. The gallery library's own
 * duration support calls extractMetadata after a setDataSource that failed,
 * which throws where nothing catches it and takes the process down -- one
 * AV1 clip on a phone with no AV1 decoder is enough. Reading it here instead
 * means a retriever that never opened is never asked anything.
 */
async function makeThumbnail(asset: Asset): Promise<boolean> {
  if (native === undefined || asset.type !== 'video') return false;
  const destination = `${THUMB_DIR}/${asset.id}.jpg`;
  try {
    const result = await native.create(asset.privatePath, destination, MAX_SIZE);
    await setAssetThumb(asset.id, destination);

    // Older builds of the native side answered with the path alone.
    if (typeof result === 'object' && typeof result.durationMs === 'number') {
      await setAssetDuration(asset.id, result.durationMs);
    }
    return true;
  } catch {
    // No decoder for this file, or no frame it could reach. thumb_path stays
    // null, so it is tried again on the next read -- which costs little and
    // starts working if the format ever becomes decodable.
    return false;
  }
}

/** The length alone, for a video whose thumbnail was made before this. */
async function fillDuration(asset: Asset): Promise<boolean> {
  if (native?.duration === undefined) return false;
  try {
    const ms = await native.duration(asset.privatePath);
    if (!(ms > 0)) return false;
    await setAssetDuration(asset.id, ms);
    return true;
  } catch {
    // Some files will not say how long they are. Left null, it is asked
    // again next time, and the tile shows no badge rather than a wrong one.
    return false;
  }
}

/**
 * Fill in what the grid needs about these videos and does not have.
 *
 * Returns how many rows changed, so a caller that has already drawn the
 * folder knows whether it is worth reading again.
 */
export async function ensureVideoFacts(
  assets: readonly Asset[],
): Promise<number> {
  if (native === undefined) return 0;

  const videos = assets.filter(asset => asset.type === 'video');

  // A missing thumbnail is the expensive case and brings the duration with
  // it, so those go first and the budget is spent there.
  const needThumb = videos
    .filter(asset => asset.thumbPath === undefined)
    .slice(0, PER_PASS);

  let changed = 0;
  for (const asset of needThumb) {
    if (await makeThumbnail(asset)) changed++;
  }

  // Imports from before the length was recorded. No frame is decoded for
  // these, so more of them fit in a pass.
  const needDuration = videos
    .filter(
      asset =>
        asset.durationMs === undefined &&
        !needThumb.some(pending => pending.id === asset.id),
    )
    .slice(0, PER_PASS);

  for (const asset of needDuration) {
    if (await fillDuration(asset)) changed++;
  }

  return changed;
}
