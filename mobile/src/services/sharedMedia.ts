import { NativeEventEmitter } from 'react-native';
import type { MediaItem } from './mediaLibrary';

/** Must match SharedMedia.kt. */
const EVENT = 'sharedMediaReceived';
const URIS_KEY = 'sharedMediaUris';
const TYPES_KEY = 'sharedMediaTypes';
const REJECTED_KEY = 'sharedMediaRejected';

/** What the native side sends, in either of the two delivery paths. */
type SharedMediaPayload = {
  [URIS_KEY]?: unknown;
  [TYPES_KEY]?: unknown;
  [REJECTED_KEY]?: unknown;
};

/**
 * Turn a shared uri into something the import pipeline can take.
 *
 * Far less is known here than about a gallery item. There is no size, because
 * the sending app does not have to report one, and no duration. The importer
 * handles that: with no size to compare against it falls back to checking the
 * copy is there and not empty.
 *
 * The name is the uri's last segment, which is usually a bare MediaStore id.
 * It is only ever shown, never used to write the file -- the copy is named
 * from the mime type like every other import.
 */
function toMediaItem(uri: string, mimeType: string): MediaItem {
  let label = uri;
  try {
    label = decodeURIComponent(uri.split('/').filter(Boolean).pop() ?? uri);
  } catch {
    // A uri that is not valid percent-encoding is still a usable uri; only
    // the label falls back.
  }
  return {
    uri,
    type: mimeType.startsWith('video/') ? 'video' : 'photo',
    mimeType,
    filename: label,
    width: 0,
    height: 0,
  };
}

/**
 * Stands in for a mime type when a share carried no file at all.
 *
 * Must match NO_FILE in SharedMedia.kt.
 */
export const SHARE_NO_FILE = 'no-file';

/** Must match ARCHIVE_TYPES in SharedMedia.kt. */
const ARCHIVE_TYPES = ['application/zip', 'application/x-zip-compressed'];

/** What arrived in one share: files to import, and archives to unpack first. */
export type SharedIntake = {
  media: MediaItem[];
  archives: string[];
  /**
   * The type each turned-away item reported. Kept so the user is told a share
   * was refused, rather than watching nothing happen.
   */
  rejected: string[];
};

export function isEmptyIntake(intake: SharedIntake): boolean {
  return (
    intake.media.length === 0 &&
    intake.archives.length === 0 &&
    intake.rejected.length === 0
  );
}

/**
 * Pair up the two parallel arrays, dropping anything malformed.
 *
 * An archive is kept as a bare uri rather than turned into a MediaItem. It is
 * neither a photo nor a video, and calling it one so that it fits the array
 * would mean every screen downstream carrying a thing that only looks like a
 * picture.
 */
function parse(payload: SharedMediaPayload | null | undefined): SharedIntake {
  const empty: SharedIntake = { media: [], archives: [], rejected: [] };
  if (!payload) return empty;
  const uris = payload[URIS_KEY];
  const types = payload[TYPES_KEY];
  const refused = payload[REJECTED_KEY];
  const rejected = Array.isArray(refused)
    ? refused.filter((type): type is string => typeof type === 'string')
    : [];
  if (!Array.isArray(uris) || !Array.isArray(types)) {
    return { ...empty, rejected };
  }

  const media: MediaItem[] = [];
  const archives: string[] = [];
  for (let i = 0; i < uris.length; i++) {
    const uri = uris[i];
    const type = types[i];
    if (typeof uri !== 'string' || typeof type !== 'string') continue;
    if (ARCHIVE_TYPES.includes(type)) {
      archives.push(uri);
    } else {
      media.push(toMediaItem(uri, type));
    }
  }
  return { media, archives, rejected };
}

/**
 * Media shared in while the app was starting.
 *
 * Arrives as the root component's initial props, from getLaunchOptions. Read
 * once -- the props do not change for the life of the component, so a second
 * read would re-import the same files.
 */
export function sharedMediaFromProps(props: unknown): SharedIntake {
  return parse(props as SharedMediaPayload);
}

/**
 * Media shared in while the app was already running.
 *
 * NativeEventEmitter with no module argument listens on the device event
 * emitter, the same channel RCTDeviceEventEmitter writes to from the native
 * side. No TurboModule is involved, so there is no spec to declare and nothing
 * to codegen.
 *
 * Not the exported DeviceEventEmitter, even though that is the same channel:
 * it is typed against a fixed map of React Native's own event names, and an
 * event of ours is not in it. NativeEventEmitter is generic, and its module
 * argument is optional -- it is only required on iOS, which this app does not
 * build for.
 */
export function subscribeSharedMedia(
  onShared: (intake: SharedIntake) => void,
): () => void {
  const emitter = new NativeEventEmitter();
  const subscription = emitter.addListener(EVENT, (payload: unknown) => {
    const intake = parse(payload as SharedMediaPayload);
    if (!isEmptyIntake(intake)) onShared(intake);
  });
  return () => subscription.remove();
}
