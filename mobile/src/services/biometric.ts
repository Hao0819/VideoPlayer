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
  ): Promise<string>;
};

/**
 * How an attempt ended.
 *
 * Not a boolean, because the ways of not getting in are not one thing.
 * 'interrupted' in particular is no verdict on the user: the system takes
 * the prompt away whenever the app stops, which is exactly what happens
 * while the device-credential screen is up.
 */
export type AuthOutcome =
  | 'ok'
  /** Backed out on purpose. */
  | 'refused'
  /** Too many tries; the phone is holding the door shut for a while. */
  | 'lockout'
  /** The system withdrew the prompt, typically because the app stopped. */
  | 'interrupted'
  /** Anything else, with the code Android gave. */
  | { failed: number };

// From BiometricPrompt's error constants.
const USER_CANCELED = 10;
const NEGATIVE_BUTTON = 13;
const LOCKOUT = 7;
const LOCKOUT_PERMANENT = 9;
const CANCELED = 5;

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

/** Ask, and say how it ended. */
export async function authenticate(
  title: string,
  subtitle: string,
  cancelLabel: string,
): Promise<AuthOutcome> {
  if (native === undefined) return { failed: 0 };

  let answer: string;
  try {
    answer = await native.authenticate(title, subtitle, cancelLabel);
  } catch {
    return { failed: 0 };
  }

  if (answer === 'ok') return 'ok';

  const code = Number(answer.startsWith('err:') ? answer.slice(4) : NaN);
  if (!Number.isFinite(code)) return { failed: 0 };

  if (code === USER_CANCELED || code === NEGATIVE_BUTTON) return 'refused';
  if (code === LOCKOUT || code === LOCKOUT_PERMANENT) return 'lockout';
  if (code === CANCELED) return 'interrupted';
  return { failed: code };
}
