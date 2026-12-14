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
  /** 宽高。同样因为绕开了 imageSize,目前可能是 0 */
  width: number;
  height: number;
  /** 字节。部分机型取不到,为 undefined */
  size?: number;
  /**
   * 视频时长,毫秒。
   *
   * 目前恒为 undefined:取它必须让 camera-roll 走 MediaMetadataRetriever,
   * 而那条路径会崩(见 loadMedia 里的注释)。缩略图角标的渲染逻辑已经写好,
   * 等换成自己查 MediaStore 的 DURATION 列之后就能用上。
   */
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
    // 只要 'fileSize'。这个列表是踩出来的,别随便往里加:
    //
    // 'filename' —— 真凶。库里是这么实现的:
    //
    //   if (includeFilename) {
    //     File file = new File(media.getString(dataIndex));   // dataIndex = MediaColumns.DATA
    //     image.putString("filename", file.getName());
    //   }
    //
    // DATA(_data,磁盘真实路径)自 Android 10 起废弃,Android 15 的分区存储下
    // 对多数媒体返回 null。new File(null) 抛 NullPointerException,没人接,
    // 直接杀进程。dumpsys activity exit-info 里是 reason=4 APP CRASH(EXCEPTION)。
    //
    // 'playableDuration' 和 'imageSize' —— 对视频调用 MediaMetadataRetriever,
    // 那段代码也有 bug:
    //
    //   try { retriever.setDataSource(fd); }
    //   catch (RuntimeException e) { /* 吞掉 */ }
    //   try { Integer.parseInt(retriever.extractMetadata(KEY_DURATION)); }
    //   catch (NumberFormatException e) { ... }
    //
    // setDataSource 失败后它照样调 extractMetadata,此时 retriever 没有数据源,
    // 抛的是 IllegalStateException,不在 catch 的类型里 —— 未捕获,进程直接死。
    // 本机没有 AV1 硬解,相册里有一个 AV1 视频就必崩。
    include: ['fileSize'],
  });

  const items: MediaItem[] = result.edges.map(edge => {
    const { node } = edge;
    const image = node.image;
    const seconds = image.playableDuration;

    return {
      uri: image.uri,
      type: isVideo(node.type) ? 'video' : 'photo',
      // filename 恒为 null(见上面 include 的注释),这里退化成 content uri 末尾的
      // 媒体 id。真实文件名要等自己查 MediaStore 的 DISPLAY_NAME 列,
      // 导入流程需要它时再做。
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
