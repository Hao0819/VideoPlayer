import type { NavigatorScreenParams } from '@react-navigation/native';
import type { MediaItem } from '../services/mediaLibrary';

/**
 * The three bottom tabs, named Library / Import / Settings in the design.
 */
export type TabParamList = {
  Library: undefined;
  Picker: undefined;
  Settings: undefined;
};

/**
 * The root stack. Everything outside Tabs is a pushed screen or a sheet.
 * Params already follow the data model (Folder / Asset), so wiring real data
 * in later will not change these signatures.
 */
export type RootStackParamList = {
  Tabs: NavigatorScreenParams<TabParamList>;

  /** 3 Folder contents, multi-select */
  Folder: { folderId: string; name: string };
  /** 9 Private folder unlock; replaces itself with Folder once passed */
  Unlock: { folderId: string; name: string };
  /** 7 Video playback */
  Player: { assetId: string; title?: string };
  /** 8 Photo viewer */
  Photo: { assetId: string; folderId?: string };
  /**
   * 6 Import in progress: copy -> verify -> delete the originals.
   *
   * Carries the whole items, not their ids. The importer needs each one's
   * uri, mime type and reported size, and nothing has stored them yet -- the
   * database row is written at the end of a successful import, not before it.
   */
  Importing: {
    items: MediaItem[];
    targetFolderId: string | null;
    deleteOriginals: boolean;
  };

  /** 2 New folder, bottom sheet */
  NewFolder: undefined;
  /** 4 Move to folder, bottom sheet */
  MoveTo: { assetIds: string[] };
};

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
