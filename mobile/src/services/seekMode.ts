import { NativeModules } from 'react-native';

type SeekModeNative = {
  setScrubbing(scrubbing: boolean): Promise<void>;
};

/**
 * How the player seeks while the progress bar is held.
 *
 * Backed by SeekModeModule on the Android side. Dragging seeks to the nearest
 * keyframe so the picture follows the finger at once; letting go goes back to
 * exact, which is where the final seek lands. Optional on purpose, like
 * screenOrientation: a JavaScript reload against an older build finds no
 * native module, and then the player simply seeks exactly all the time.
 */
const native = NativeModules.SeekMode as SeekModeNative | undefined;

/**
 * Resolves once the player has switched, so the seek sent next is answered the
 * way it was meant to be. Never rejects: a seek must not be lost to this.
 */
export function setSeekScrubbing(scrubbing: boolean): Promise<void> {
  if (native === undefined) return Promise.resolve();
  return native.setScrubbing(scrubbing).catch(() => undefined);
}
