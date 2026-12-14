import {
  Linking,
  PermissionsAndroid,
  Platform,
  type Permission,
} from 'react-native';

/**
 * 相册访问权限的三种状态。
 *
 * 关键点:API 34+ 存在「部分授权」—— 用户只放行自己挑的那几张。
 * 这时 PermissionsAndroid.request() 返回的仍然是 'granted',
 * 如果按「granted 就等于能读全部」来写,bug 会藏得很深:
 * 列表只少了一部分,看起来像相册本来就这么点东西。
 *
 * 判定依据是官方约定的组合:
 *   READ_MEDIA_VISUAL_USER_SELECTED 被授予,
 *   而 READ_MEDIA_IMAGES / READ_MEDIA_VIDEO 没有  →  部分授权
 */
export type MediaAccess = 'full' | 'partial' | 'denied';

const P = PermissionsAndroid.PERMISSIONS;

/** Android 的 API 级别。非 Android 返回 0。 */
function apiLevel(): number {
  if (Platform.OS !== 'android') {
    return 0;
  }
  const raw = Platform.Version;
  return typeof raw === 'number' ? raw : Number.parseInt(String(raw), 10);
}

/** 当前该向系统申请哪几项,取决于 API 级别 */
function wantedPermissions(api: number): Permission[] {
  if (api >= 34) {
    // 带上 VISUAL_USER_SELECTED,系统弹窗才会出现「选择照片和视频」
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

/** 只查当前状态,不弹窗 */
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
 * 弹窗申请,然后重新查一遍真实状态。
 *
 * 不直接看 requestMultiple 的返回值 —— 部分授权时它给的也是 'granted',
 * 只有 checkMediaAccess() 的组合判定才分得清。
 */
export async function requestMediaAccess(): Promise<MediaAccess> {
  if (Platform.OS !== 'android') {
    return 'full';
  }
  try {
    await PermissionsAndroid.requestMultiple(wantedPermissions(apiLevel()));
  } catch {
    // 弹窗被系统拒绝打开(例如短时间内重复申请),按当前实际状态处理
  }
  return checkMediaAccess();
}

/**
 * 跳到本应用的系统设置页。
 * 部分授权想升到完全授权,只能用户自己去设置里改,App 无法再次弹窗索要。
 */
export function openAppSettings(): Promise<void> {
  return Linking.openSettings();
}
