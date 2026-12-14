import { CameraRoll } from '@react-native-camera-roll/camera-roll';

/**
 * 相册里的一项。字段按方案里的 Asset 模型取,
 * 导入时直接映射过去,不用再转一层。
 */
export type MediaItem = {
  /** 相册里的 uri,在导入前作为唯一标识 */
  uri: string;
  type: 'photo' | 'video';
  filename: string;
  width: number;
  height: number;
  /** 字节。部分机型取不到,为 undefined */
  size?: number;
  /** 视频时长,毫秒 */
  durationMs?: number;
  /** 拍摄或加入相册的时间,毫秒时间戳 */
  createdAt?: number;
};

export type MediaPage = {
  items: MediaItem[];
  /** 还有更多可翻 */
  hasNextPage: boolean;
  /** 下一页的游标,传回 loadMedia 的 after */
  endCursor?: string;
};

/**
 * camera-roll 在 Android 上把 node.type 返回成 MIME 串(video/mp4),
 * 在 iOS 上返回 'image' / 'video'。两种都认。
 */
function isVideo(nodeType: string | undefined): boolean {
  return typeof nodeType === 'string' && nodeType.toLowerCase().includes('video');
}

/**
 * 读取相册。部分授权时系统只会返回用户选中的那些,
 * 这里不做特殊处理 —— 拿到多少就是多少,能否看到全部由权限层判定并提示。
 */
export async function loadMedia(options?: {
  first?: number;
  after?: string;
}): Promise<MediaPage> {
  const result = await CameraRoll.getPhotos({
    first: options?.first ?? 60,
    after: options?.after,
    assetType: 'All',
    include: ['filename', 'fileSize', 'imageSize', 'playableDuration'],
  });

  const items: MediaItem[] = result.edges.map(edge => {
    const { node } = edge;
    const image = node.image;
    const seconds = image.playableDuration;

    return {
      uri: image.uri,
      type: isVideo(node.type) ? 'video' : 'photo',
      filename: image.filename ?? image.uri.split('/').pop() ?? 'unknown',
      width: image.width,
      height: image.height,
      size: image.fileSize ?? undefined,
      durationMs:
        typeof seconds === 'number' && seconds > 0
          ? Math.round(seconds * 1000)
          : undefined,
      createdAt:
        typeof node.timestamp === 'number'
          ? Math.round(node.timestamp * 1000)
          : undefined,
    };
  });

  return {
    items,
    hasNextPage: result.page_info.has_next_page,
    endCursor: result.page_info.end_cursor,
  };
}

/** 视频时长格式化成 m:ss,给缩略图角标用 */
export function formatDuration(durationMs: number): string {
  const total = Math.round(durationMs / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
