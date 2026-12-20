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
  Folder: {
    folderId: string;
    name: string;
    locked?: boolean;
    /**
     * Opens straight into choosing a cover. The cover is picked from what
     * is inside, so that choice cannot be made from the library -- but the
     * library can at least put the user in front of the grid rather than
     * leaving them to find the menu again once they are in.
     */
    chooseCover?: boolean;
  };
  /** 9 Private folder unlock; replaces itself with Folder once passed */
  /**
   * 7 Video playback.
   *
   * uri is the file that plays; assetId is its database row, which is what
   * "set as folder cover" and "move to" act on. They were one field called
   * assetId that held a path, which is how the photo viewer ended up with a
   * file path in its title bar.
   *
   * Both the row and the folder are optional, because not everything that
   * can be played has been imported.
   */
  Player: {
    uri: string;
    assetId?: string;
    folderId?: string;
    title?: string;
  };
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
    /**
     * Zip uris to unpack before importing, from a share. The screen does that
     * first and adds what comes out to items, so the run that follows is an
     * ordinary import and knows nothing about archives.
     */
    archives?: string[];
    /**
     * Types of shared items that were turned away, so the screen can say so.
     * Not imported, only reported.
     */
    rejected?: string[];
    targetFolderId: string | null;
    deleteOriginals: boolean;
  };

  /** Writes an mp4 copy of a transport-stream video, beside the original. */
  ConvertToMp4: { assetId: string; title: string };

  /** Lately imported, reached from Settings rather than shown on the library */
  Recent: undefined;

  /** 2 New folder, bottom sheet */
  /**
   * 2 New folder. parentId puts the new one inside that folder; without it
   * the folder is made at the top level of the library.
   */
  NewFolder: { parentId?: string; parentName?: string } | undefined;
  /**
   * 4 Move to folder, bottom sheet.
   *
   * fromFolderId is the folder the items are leaving, so that one is not
   * offered as a destination.
   *
   * moveFolderIds moves folders instead of assets: assetIds is then empty,
   * and none of them, nor anything inside them, is offered -- a folder
   * cannot be put inside itself.
   */
  MoveTo: {
    assetIds: string[];
    fromFolderId: string;
    moveFolderIds?: string[];
  };
};

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
