import {
  DocumentDirectoryPath,
  copyFile,
  exists,
  mkdir,
  moveFile,
  stat,
  unlink,
} from '@dr.pogodin/react-native-fs';
import { CameraRoll } from '@react-native-camera-roll/camera-roll';
import { createFolder, findFolderByName, insertAsset, newId } from '../db';
import type { MediaItem } from './mediaLibrary';

/** The shortest gap between two progress reports, in milliseconds. */
const PROGRESS_MS = 100;

/** Where imported files live, under the app's own storage. */
export const MEDIA_DIR = `${DocumentDirectoryPath}/media`;

/**
 * Extensions for the formats a phone gallery actually holds.
 *
 * Derived from the mime type because there is no file name to take one from:
 * camera-roll cannot give DISPLAY_NAME without the 'include' entry that
 * crashes on this device. An unknown type simply gets no extension -- media3
 * and Fresco both sniff the content, so playback and thumbnails do not depend
 * on it. It is kept so the files stay legible over adb and so a later "export
 * to gallery" has something to name them.
 */
const EXTENSIONS: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/x-matroska': 'mkv',
  'video/webm': 'webm',
  'video/3gpp': '3gp',
  'video/x-msvideo': 'avi',
  'video/mpeg': 'mpg',
  // A transport stream, which is what a lot of downloaded video is. Its
  // subtype is nothing like its extension, which is why it needs naming
  // here: nine of these landed with no name at all before.
  // Two spellings. The registered type is mp2t, but a phone's own metadata
  // reports mp2ts -- which is what these nine turned out to be -- and either
  // can reach us depending on who was asked.
  'video/mp2t': 'ts',
  'video/mp2ts': 'ts',
  'video/x-ms-wmv': 'wmv',
  'video/x-flv': 'flv',
  'video/x-m4v': 'm4v',
  'video/3gpp2': '3g2',
  'video/ogg': 'ogv',
  'image/tiff': 'tif',
};

/**
 * An extension for a type, falling back to the type's own subtype.
 *
 * The table above only needs to carry the types whose extension is not just
 * the subtype. Everything else -- and everything a future phone invents --
 * can be read off the mime type, which beats landing a file with no name at
 * all: that is what made these impossible to export.
 */
function extensionFromMime(mime: string): string | undefined {
  const known = EXTENSIONS[mime];
  if (known !== undefined) return known;

  const slash = mime.indexOf('/');
  if (slash < 0) return undefined;

  const subtype = mime.slice(slash + 1).replace(/^(x-|vnd\.)/, '');
  return /^[a-z0-9]{2,8}$/.test(subtype) ? subtype : undefined;
}

/** Which of the three steps an item is on. */
export type ImportStage = 'waiting' | 'copying' | 'verifying' | 'done' | 'failed';

export type ImportItemReport = {
  /** The gallery uri, which identifies the item while it is being imported. */
  uri: string;
  fileName: string;
  size?: number;
  stage: ImportStage;
  /** Why it failed, for the row to show. Only set when stage is 'failed'. */
  error?: string;
};

export type ImportReport = {
  items: readonly ImportItemReport[];
  /** Index of the item being worked on, or -1 once the copying is over. */
  current: number;
  /** 'copy' and 'verify' run per item; 'delete' is one request for the lot. */
  phase: 'copy' | 'delete' | 'finished';
};

export type ImportOutcome = {
  imported: number;
  failed: number;
  /**
   * How many folders the run filed things into, from the folders inside an
   * archive. Counts the ones it found as well as the ones it made, since
   * importing the same archive twice reuses them.
   *
   * Non-zero means the files are filed already, so the screen does not offer
   * to put them all in one folder -- that would undo it.
   */
  foldersMade: number;
  /**
   * The rows this run created, in the order they were imported.
   *
   * Carried out of the import so the screen can offer to file them somewhere
   * the moment it is done. Nothing else can work it out afterwards: an
   * import adds to whatever is already in Uncategorised, so "what just came
   * in" is not a question the library can answer once the run is over.
   */
  assetIds: readonly string[];
  /** True when the run stopped early because the user asked it to. */
  cancelled: boolean;
  /** Whether the originals are gone from the gallery. */
  originalsDeleted: boolean;
  /**
   * Set when deletion did not happen even though it was asked for. Declining
   * the system dialog lands here; it is not an import failure.
   */
  deleteNote?: 'declined' | 'unsupported' | 'not-requested' | 'cancelled';
};

function fileNameFor(item: MediaItem): string {
  const ext =
    item.mimeType === undefined ? undefined : extensionFromMime(item.mimeType);
  const base = newId();
  return ext ? `${base}.${ext}` : base;
}

/**
 * Whether the original can be deleted through MediaStore.
 *
 * Only a MediaStore uri can go through createDeleteRequest. Gallery items
 * qualify; something shared in from another app may arrive as that app's
 * FileProvider uri, which MediaStore cannot touch. Checking the authority
 * means the user is offered deletion only when it can actually happen.
 */
export function canDeleteOriginal(uri: string): boolean {
  return uri.startsWith('content://media/');
}

/**
 * Copy the chosen items into private storage, check each copy, record them,
 * and only then ask to delete the originals.
 *
 * The order is the plan document's and it is the whole point: copy, verify,
 * then delete. An original is never put up for deletion unless its own copy
 * was written and measured. A file that fails is cleaned up and skipped, and
 * the rest still go through.
 */
export async function importMedia(options: {
  items: readonly MediaItem[];
  targetFolderId: string | null;
  deleteOriginals: boolean;
  onProgress?: (report: ImportReport) => void;
  /**
   * Asked between items. Cancelling cannot interrupt a copy in progress --
   * copyFile has no abort -- so the current file finishes and nothing after it
   * starts. Everything already copied stays imported; that is the point of
   * recording each item as it completes rather than at the end.
   */
  shouldStop?: () => boolean;
}): Promise<ImportOutcome> {
  const { items, targetFolderId, deleteOriginals, onProgress, shouldStop } =
    options;

  const reports: ImportItemReport[] = items.map(item => ({
    uri: item.uri,
    fileName: item.filename,
    size: item.size,
    stage: 'waiting',
  }));

  /**
   * Tell the screen where the run is, at most [PROGRESS_MS] apart.
   *
   * Every report redraws the list, and there were two per file: one when
   * its copy started and one when it was being checked. For a few large
   * videos that is nothing; for an archive of three hundred small pictures
   * it was six hundred redraws, and the copies themselves were over in a
   * few milliseconds each, so nobody could read any of it anyway.
   *
   * The report that ends the run is forced through, or the screen would
   * finish showing a moment that is no longer true.
   */
  let lastEmit = 0;
  const emit = (
    current: number,
    phase: ImportReport['phase'],
    force = false,
  ) => {
    const now = Date.now();
    if (!force && now - lastEmit < PROGRESS_MS) return;
    lastEmit = now;
    onProgress?.({ items: [...reports], current, phase });
  };

  if (!(await exists(MEDIA_DIR))) {
    await mkdir(MEDIA_DIR);
  }

  /**
   * One stamp for the whole run.
   *
   * Every row of this import ties on it, so position is what orders them, and
   * the batch keeps the order it was handed -- the order of a zip's entries,
   * or of the gallery selection. Per-file stamps gave the opposite: newest
   * first within a run reverses it, and the files that shared a millisecond
   * had nothing to order them at all.
   */
  const importedAt = Date.now();

  /** Originals whose copy is on disk, verified and recorded. */
  const deletable: string[] = [];
  /** Ids of the rows written, so the screen can offer to file them. */
  const assetIds: string[] = [];

  /**
   * Folders made for this run, by their path under the destination.
   *
   * An archive's folders are made the first time something needs one, not
   * up front: an archive that turns out to hold nothing readable should
   * leave no empty folders behind, and nothing is known to be readable
   * until it has been copied and checked.
   */
  const madeFolders = new Map<string, string>();

  /** Where one item goes: the destination, or a folder under it. */
  const folderFor = async (
    path: readonly string[] | undefined,
  ): Promise<string | null> => {
    let parent = targetFolderId ?? null;
    if (path === undefined) return parent;

    let key = '';
    for (const name of path) {
      key += `/${name}`;
      const made = madeFolders.get(key);
      if (made !== undefined) {
        parent = made;
        continue;
      }
      const existing = await findFolderByName(parent, name);
      const id = existing ?? (await createFolder({ name, parentId: parent }));
      madeFolders.set(key, id.id);
      parent = id.id;
    }
    return parent;
  };
  let imported = 0;
  let failed = 0;

  let cancelled = false;

  for (let i = 0; i < items.length; i++) {
    if (shouldStop?.()) {
      cancelled = true;
      break;
    }

    const item = items[i];
    const report = reports[i];
    if (!item || !report) continue;

    const destination = `${MEDIA_DIR}/${fileNameFor(item)}`;

    try {
      report.stage = 'copying';
      emit(i, 'copy');
      if (item.temporary) {
        // A rename within the app's own storage: no bytes move at all.
        // Unpacking a 2 GB archive used to write 4 GB, once into the
        // unpacking directory and once here.
        //
        // Given as a path, not a uri: the library strips the prefix itself
        // but percent-decodes what is left, and a name is not escaped.
        await moveFile(item.uri.replace(/^file:\/\//, ''), destination);
      } else {
        await copyFile(item.uri, destination);
      }

      report.stage = 'verifying';
      emit(i, 'copy');
      const written = await stat(destination);

      // The gallery's reported size is the only reference available, so it is
      // what the copy is checked against. When the gallery did not report one
      // the check falls back to "the file exists and is not empty", which is
      // weaker but still catches a truncated or failed copy.
      if (written.size === 0) {
        throw new Error('empty');
      }
      if (item.size !== undefined && written.size !== item.size) {
        throw new Error(`size ${written.size} != ${item.size}`);
      }

      // Recorded only now. A row claims the file is there, so it is written
      // once that is known to be true.
      const row = await insertAsset({
        type: item.type,
        fileName: report.fileName,
        privatePath: destination,
        size: written.size,
        durationMs: item.durationMs,
        folderId: (await folderFor(item.folderPath)) ?? undefined,
        importedAt,
        position: i,
      });

      assetIds.push(row.id);
      report.stage = 'done';
      imported++;
      if (canDeleteOriginal(item.uri)) {
        deletable.push(item.uri);
      }
    } catch (error) {
      report.stage = 'failed';
      report.error = error instanceof Error ? error.message : 'unknown';
      failed++;

      // Leave nothing half-written behind. A partial file would otherwise sit
      // in private storage with no row pointing at it, and a retry would hit
      // the UNIQUE constraint on private_path.
      try {
        if (await exists(destination)) {
          await unlink(destination);
        }
      } catch {
        // Nothing useful to do if even the cleanup fails; the import result
        // already reports this item as failed.
      }
    }

    emit(i, 'copy');
  }

  // A cancelled run does not go on to ask about deleting originals. The user
  // stopped the import; taking their photos away would be the opposite of
  // what they asked for.
  if (!deleteOriginals || cancelled) {
    emit(-1, 'finished', true);
    return {
      imported,
      failed,
      assetIds,
      foldersMade: madeFolders.size,
      cancelled,
      originalsDeleted: false,
      deleteNote: 'not-requested',
    };
  }

  if (deletable.length === 0) {
    emit(-1, 'finished', true);
    return {
      imported,
      failed,
      assetIds,
      foldersMade: madeFolders.size,
      cancelled,
      originalsDeleted: false,
      deleteNote: imported === 0 ? 'not-requested' : 'unsupported',
    };
  }

  // Nothing is asked of the user once they have stopped the run. Leaving the
  // screen counts as stopping it, and the delete request is a system dialog:
  // it would otherwise appear over whatever screen they moved to, about files
  // they had just walked away from. The copies that are already in stand.
  if (cancelled) {
    emit(-1, 'finished', true);
    return {
      imported,
      failed,
      assetIds,
      foldersMade: madeFolders.size,
      cancelled,
      originalsDeleted: false,
      deleteNote: 'cancelled',
    };
  }

  emit(-1, 'delete', true);
  try {
    // One request for the batch: createDeleteRequest shows a single system
    // dialog for every uri, rather than one per file.
    await CameraRoll.deletePhotos(deletable);
    emit(-1, 'finished', true);
    return {
      imported,
      failed,
      assetIds,
      foldersMade: madeFolders.size,
      cancelled,
      originalsDeleted: true,
    };
  } catch {
    // The user said no in the system dialog, which the native side surfaces as
    // a rejection. The import itself stands: the copies are in and recorded,
    // and the originals simply stay where they are.
    emit(-1, 'finished', true);
    return {
      imported,
      failed,
      assetIds,
      foldersMade: madeFolders.size,
      cancelled,
      originalsDeleted: false,
      deleteNote: 'declined',
    };
  }
}
