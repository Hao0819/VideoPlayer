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
  /**
   * 8 Photo viewer.
   *
   * Takes the folder as well as the asset, because the viewer shows the whole
   * folder: the strip along the bottom, and swiping from one photo to the
   * next. assetId is the database id, which is what "set as folder cover"
   * and "move to" act on -- not the file path.
   */
  Photo: { assetId: string; folderId: string };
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
  /**
   * 4 Move to folder, bottom sheet.
   *
   * fromFolderId is the folder the items are leaving, so that one is not
   * offered as a destination.
   */
  MoveTo: { assetIds: string[]; fromFolderId: string };
};

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
