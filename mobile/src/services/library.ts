import type { MediaItem } from './mediaLibrary';

/** 资源库首页的筛选项 */
export type MediaFilter = 'all' | 'video' | 'photo';

export type Folder = {
  id: string;
  name: string;
  itemCount: number;
  /** 私密文件夹,打开前要过生物识别 */
  locked: boolean;
  /** 封面拼图用的前 4 张缩略图。不足 4 张就渲染占位块 */
  coverUris: readonly string[];
};

export type LibrarySnapshot = {
  folders: readonly Folder[];
  recent: readonly MediaItem[];
  videoCount: number;
  photoCount: number;
};

const EMPTY: LibrarySnapshot = {
  folders: [],
  recent: [],
  videoCount: 0,
  photoCount: 0,
};

/**
 * 读取资源库。
 *
 * 现在恒为空 —— App 自己的存储层还没建,导入流程(MVP 第 7 项)也还没做,
 * 所以库里确实一件东西都没有。这不是占位假数据:界面显示的空态是真实状态。
 *
 * 这里就是之后接 SQLite 的接缝。folders / recent / 计数都从这一个函数出,
 * 界面不关心数据从哪来,换成真实查询时上层不用改。
 *
 * filter 目前没有用到,但签名先留着 —— 筛选要在查询层做,
 * 不能把全部数据读出来再在内存里过滤。
 */
export async function loadLibrary(
  _filter: MediaFilter,
): Promise<LibrarySnapshot> {
  return EMPTY;
}
