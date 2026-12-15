import { NativeModules } from 'react-native';

type ScreenOrientationNative = {
  lockLandscape(): void;
  lockPortrait(): void;
  unlock(): void;
};

/**
 * Turning the screen, for the player's full-screen mode.
 *
 * Backed by ScreenOrientationModule on the Android side. Optional on purpose:
 * this file is JavaScript and reloads on its own, while the native module
 * only arrives with a rebuild, so a reload against an older build finds
 * nothing here. Missing, full screen still works -- it just does not turn.
 */
const native = NativeModules.ScreenOrientation as
  | ScreenOrientationNative
  | undefined;

/** Whether the installed build can turn the screen at all. */
export const canRotate = native !== undefined;

export function lockLandscape(): void {
  native?.lockLandscape();
}

export function lockPortrait(): void {
  native?.lockPortrait();
}

export function unlockOrientation(): void {
  native?.unlock();
}
