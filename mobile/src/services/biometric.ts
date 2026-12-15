import { NativeModules } from 'react-native';

type BiometricNative = {
  isAvailable(): Promise<boolean>;
  authenticate(
    title: string,
    subtitle: string,
    cancelLabel: string,
  ): Promise<boolean>;
};

/**
 * The lock on a private folder, over Android's own prompt.
 *
 * Optional, like the other native modules here: this file reloads on its own
 * while the native side only arrives with a rebuild. Missing, canLock is
 * false and the screen says the phone cannot do it -- which is also what an
 * phone with no sensor and no PIN gets, and is the honest answer in both
 * cases.
 */
const native = NativeModules.Biometric as BiometricNative | undefined;

/** Whether this phone can ask at all: a sensor or a PIN, and one enrolled. */
export async function canLock(): Promise<boolean> {
  if (native === undefined) return false;
  try {
    return await native.isAvailable();
  } catch {
    return false;
  }
}

/** Ask. True only when the user proved who they are. */
export async function authenticate(
  title: string,
  subtitle: string,
  cancelLabel: string,
): Promise<boolean> {
  if (native === undefined) return false;
  try {
    return await native.authenticate(title, subtitle, cancelLabel);
  } catch {
    // A rejection is a refusal to open, the same as a no.
    return false;
  }
}
