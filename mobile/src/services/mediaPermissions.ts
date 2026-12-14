import {
  Linking,
  PermissionsAndroid,
  Platform,
  type Permission,
} from 'react-native';

/**
 * The three states of gallery access.
 *
 * The one that matters: API 34+ has partial access, where the user shares
 * only the items they picked. PermissionsAndroid.request() still reports
 * 'granted' in that case. Treating granted as "we can read everything" hides
 * the bug well: the list is merely short, which looks like a small gallery.
 *
 * The documented way to tell them apart is the combination:
 *   READ_MEDIA_VISUAL_USER_SELECTED granted,
 *   READ_MEDIA_IMAGES / READ_MEDIA_VIDEO not  ->  partial access
 */
export type MediaAccess = 'full' | 'partial' | 'denied';

const P = PermissionsAndroid.PERMISSIONS;

/** The Android API level. Returns 0 off Android. */
function apiLevel(): number {
  if (Platform.OS !== 'android') {
    return 0;
  }
  const raw = Platform.Version;
  return typeof raw === 'number' ? raw : Number.parseInt(String(raw), 10);
}

/** Which permissions to ask for, which depends on the API level */
function wantedPermissions(api: number): Permission[] {
  if (api >= 34) {
    // Including VISUAL_USER_SELECTED is what puts "Select photos and videos"
    // in the system dialog
    return [
      P.READ_MEDIA_IMAGES,
      P.READ_MEDIA_VIDEO,
      P.READ_MEDIA_VISUAL_USER_SELECTED,
    ];
  }
  if (api >= 33) {
    return [P.READ_MEDIA_IMAGES, P.READ_MEDIA_VIDEO];
  }
  return [P.READ_EXTERNAL_STORAGE];
}

/** Read the current state without prompting */
export async function checkMediaAccess(): Promise<MediaAccess> {
  if (Platform.OS !== 'android') {
    return 'full';
  }
  const api = apiLevel();

  if (api >= 33) {
    const [images, videos] = await Promise.all([
      PermissionsAndroid.check(P.READ_MEDIA_IMAGES),
      PermissionsAndroid.check(P.READ_MEDIA_VIDEO),
    ]);
    if (images && videos) {
      return 'full';
    }

    if (api >= 34) {
      const selected = await PermissionsAndroid.check(
        P.READ_MEDIA_VISUAL_USER_SELECTED,
      );
      if (selected) {
        return 'partial';
      }
    }
    return 'denied';
  }

  const legacy = await PermissionsAndroid.check(P.READ_EXTERNAL_STORAGE);
  return legacy ? 'full' : 'denied';
}

/**
 * Prompt, then read the real state again.
 *
 * The return value of requestMultiple is not enough: it says 'granted' for
 * partial access too. Only the combination checkMediaAccess() looks at can
 * tell the two apart.
 */
export async function requestMediaAccess(): Promise<MediaAccess> {
  if (Platform.OS !== 'android') {
    return 'full';
  }
  try {
    await PermissionsAndroid.requestMultiple(wantedPermissions(apiLevel()));
  } catch {
    // The system can refuse to show the dialog, for instance when asked
    // repeatedly in quick succession. Fall through to the current state.
  }
  return checkMediaAccess();
}

/**
 * Open this app's page in system settings.
 * Going from partial to full access is only possible there: the app cannot
 * ask for it again with a dialog.
 */
export function openAppSettings(): Promise<void> {
  return Linking.openSettings();
}
