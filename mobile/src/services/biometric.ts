import { NativeModules } from 'react-native';

/**
 * Whether the phone can ask, and why not when it cannot.
 *
 * 'ok' means it can. The rest come straight from BiometricManager, except
 * 'unavailable', which is this file's own answer when the native side is not
 * in the running build at all.
 */
export type LockStatus =
  | 'ok'
  | 'no_hardware'
  | 'hw_unavailable'
  | 'none_enrolled'
  | 'update_required'
  | 'unsupported'
  | 'no_activity'
  | 'unknown'
  | 'unavailable';

type BiometricNative = {
  status(): Promise<string>;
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
 * while the native side only arrives with a rebuild.
 */
const native = NativeModules.Biometric as BiometricNative | undefined;

const KNOWN: readonly LockStatus[] = [
  'ok',
  'no_hardware',
  'hw_unavailable',
  'none_enrolled',
  'update_required',
  'unsupported',
  'no_activity',
  'unknown',
];

/**
 * Ask the phone whether it can verify anyone, and why not if it cannot.
 *
 * This used to answer a plain boolean and the folder menu hid the option on
 * false. A feature that is silently not there leaves nobody, the user least
 * of all, any way to find out what the phone actually said.
 */
export async function lockStatus(): Promise<LockStatus> {
  if (native === undefined) return 'unavailable';
  try {
    const reported = await native.status();
    const match = KNOWN.find(value => value === reported);
    return match ?? 'unknown';
  } catch {
    return 'unknown';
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
