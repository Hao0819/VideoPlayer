import { NativeModules } from 'react-native';
import { setAssetThumb } from '../db';
import type { Asset } from '../db';
import { MEDIA_DIR } from './importMedia';

type VideoThumbnailNative = {
  create(
    sourcePath: string,
    destPath: string,
    maxSize: number,
  ): Promise<string>;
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
 * How many to make in one pass.
 *
 * Decoding a frame is not free, and a folder of hundreds of videos that have
 * never had one would otherwise hold up the first read of it. What is left
 * is picked up by the next read, so a big folder fills in over a few visits
 * rather than stalling once.
 */
const PER_PASS = 24;

/** Make a thumbnail for one video. Resolves to its path, or null on failure. */
export async function makeThumbnail(asset: Asset): Promise<string | null> {
  if (native === undefined || asset.type !== 'video') return null;
  const destination = `${THUMB_DIR}/${asset.id}.jpg`;
  try {
    await native.create(asset.privatePath, destination, MAX_SIZE);
    await setAssetThumb(asset.id, destination);
    return destination;
  } catch {
    // No decoder for this file, or no frame it could reach. thumb_path stays
    // null, so it is tried again on the next read -- which costs little and
    // starts working if the format ever becomes decodable.
    return null;
  }
}

/**
 * Fill in the missing thumbnails among these assets.
 *
 * Returns the ones that were made, by asset id, so the caller can show them
 * without going back to the database.
 */
export async function ensureThumbnails(
  assets: readonly Asset[],
): Promise<ReadonlyMap<string, string>> {
  const made = new Map<string, string>();
  if (native === undefined) return made;

  const pending = assets
    .filter(asset => asset.type === 'video' && asset.thumbPath === undefined)
    .slice(0, PER_PASS);

  for (const asset of pending) {
    const path = await makeThumbnail(asset);
    if (path !== null) made.set(asset.id, path);
  }
  return made;
}
