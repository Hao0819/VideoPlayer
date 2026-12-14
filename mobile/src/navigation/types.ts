import type { NavigatorScreenParams } from '@react-navigation/native';

/**
 * 底部标签栏三个 tab,对应设计稿「资源库 / 导入 / 设置」。
 */
export type TabParamList = {
  Library: undefined;
  Picker: undefined;
  Settings: undefined;
};

/**
 * 根 Stack。Tabs 之外都是压栈的整屏或弹层。
 * 参数先按数据模型(Folder / Asset)定下来,后面接真实数据时不用再改签名。
 */
export type RootStackParamList = {
  Tabs: NavigatorScreenParams<TabParamList>;

  /** 3 文件夹内容(多选) */
  Folder: { folderId: string; name: string };
  /** 9 私密文件夹验证,通过后 replace 成 Folder */
  Unlock: { folderId: string; name: string };
  /** 7 视频播放 */
  Player: { assetId: string; title?: string };
  /** 8 照片查看 */
  Photo: { assetId: string; folderId?: string };
  /** 6 导入搬运中:复制 → 校验 → 删除原件 */
  Importing: {
    assetIds: string[];
    targetFolderId: string | null;
    deleteOriginals: boolean;
  };

  /** 2 新建文件夹(底部弹层) */
  NewFolder: undefined;
  /** 4 移动到文件夹(底部弹层) */
  MoveTo: { assetIds: string[] };
};

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
