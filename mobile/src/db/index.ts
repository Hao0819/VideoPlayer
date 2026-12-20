/**
 * The storage layer. Folder and Asset, as the plan document's data model
 * defines them, kept in SQLite inside the app's own storage.
 *
 * Everything above this folder works in the app's own types; the snake_case
 * columns and 0/1 booleans do not leave it.
 */
export { getDatabase, closeDatabase, newId, SCHEMA_VERSION } from './database';

export {
  insertAsset,
  moveAssets,
  getAssets,
  deleteAssets,
  listAssets,
  listAssetFiles,
  searchAssets,
  setAssetSize,
  setAssetThumb,
  setAssetDuration,
  sortFolderByName,
  listRecent,
  countByType,
  countByTypeInFolder,
} from './assets';

export {
  createFolder,
  findFolderByName,
  getFolder,
  renameFolder,
  setFolderCover,
  setFolderPrivate,
  deleteFolder,
  listFolders,
  listFolderTree,
  setFolderParent,
  setFolderPinned,
  listFolderSummaries,
  countUncategorised,
} from './folders';

export type {
  Folder,
  Asset,
  FolderPath,
  FolderSummary,
  MediaFilter,
} from './types';
