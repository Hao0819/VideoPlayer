import { DocumentDirectoryPath } from '@dr.pogodin/react-native-fs';
import { compareNatural } from './naturalOrder';
import { NativeModules } from 'react-native';
import type { MediaItem } from './mediaLibrary';

type ExtractedFile = {
  path: string;
  name: string;
  /**
   * Where the entry sat in the archive: season/ep2.zip/01.jpg. Shown to
   * nobody, only compared, so that things come out in the order the archive
   * filed them rather than jumbled by file name alone.
   */
  sortName: string;
  mimeType: string;
  size: number;
};

type ExtractResult = {
  files: ExtractedFile[];
  skipped: number;
  failed: number;
  outOfSpace: boolean;
};

type ZipNative = {
  extract(uriString: string, destDir: string): Promise<ExtractResult>;
  clear(destDir: string): Promise<boolean>;
};

/**
 * Optional, like the other native modules here: this file reloads on its own
 * while the native side only arrives with a rebuild.
 */
const native = NativeModules.Zip as ZipNative | undefined;

export const canUnpackZip = native !== undefined;

/**
 * Where entries are unpacked on the way in.
 *
 * Deliberately not under MEDIA_DIR. Everything in there is meant to be a file
 * some database row points at, and a run that dies half way would otherwise
 * leave things sitting among the real assets with nothing to say they are not
 * assets themselves.
 */
const UNPACK_DIR = `${DocumentDirectoryPath}/unzip`;

export type Unpacked = {
  items: MediaItem[];
  /** Entries that were not pictures or videos, and so were left alone. */
  skipped: number;
  /** Entries that could not be read. An encrypted archive fails every one. */
  failed: number;
  /**
   * Whether unpacking stopped for want of disk space rather than finishing.
   *
   * Its own flag, not another failure: what to do about it is to free some
   * room and try again, which is nothing like what to do about a zip that
   * has a password on it.
   */
  outOfSpace: boolean;
  /** Pass to discardUnpacked once the import has finished with them. */
  dir: string | null;
};

/**
 * Unpack the media out of shared archives, ready for the ordinary import.
 *
 * An archive inside an archive is opened as well, a few levels down. The
 * native side does that walking; everything comes back flat, so a zip of
 * zips arrives here looking exactly like a zip of videos.
 *
 * The files come out as file:// items with a real size, so the import copies
 * them into storage, names them from the mime type, thumbnails them and
 * measures them exactly as a gallery import does. Nothing about zips reaches
 * any of that code.
 *
 * It does mean the contents are written twice, once here and once by the
 * copy. That is the price of there being only one import path, and only one
 * import path is why a file out of a zip gets a correct extension, a
 * thumbnail and a length without any of it being written a second time.
 */
export async function unpackArchives(
  uris: readonly string[],
): Promise<Unpacked> {
  if (native === undefined || uris.length === 0) {
    return { items: [], skipped: 0, failed: 0, outOfSpace: false, dir: null };
  }

  const items: MediaItem[] = [];
  let skipped = 0;
  let failed = 0;
  let outOfSpace = false;

  for (let i = 0; i < uris.length; i++) {
    const uri = uris[i];
    if (uri === undefined) continue;

    // One directory per archive, so two zips sharing a file name do not
    // land on each other.
    const dir = `${UNPACK_DIR}/${i}`;
    try {
      const result = await native.extract(uri, dir);
      skipped += result.skipped;
      failed += result.failed;
      outOfSpace = outOfSpace || result.outOfSpace;

      // Sorted by where each entry sat in the archive, not left in the order
      // the archive stores them. That order is whatever the tool that wrote
      // the zip happened to produce -- often the order a disk listed its
      // files in -- and says nothing about the order the author meant, which
      // is in the names. Another program unpacking the same zip shows the
      // same jumble for the same reason: it is in the file.
      //
      // By the whole path and not the file name, because folders and inner
      // archives are how an archive of several things keeps them apart. A
      // zip holding one zip per episode calls the first page of every
      // episode the same thing, and sorting on that name alone laid every
      // episode's page 1 before any episode's page 2.
      //
      // Entries are sorted within one archive only, so two zips shared
      // together stay in the order they were given.
      const ordered = [...result.files].sort((a, b) =>
        compareNatural(a.sortName, b.sortName),
      );
      for (const file of ordered) {
        items.push({
          uri: `file://${file.path}`,
          type: file.mimeType.startsWith('video/') ? 'video' : 'photo',
          mimeType: file.mimeType,
          filename: file.name,
          size: file.size,
          width: 0,
          height: 0,
        });
      }
    } catch {
      // A zip that will not open at all. Counted so the screen can say
      // something happened rather than reporting an empty archive.
      failed++;
    }
  }

  return { items, skipped, failed, outOfSpace, dir: UNPACK_DIR };
}

/** Throw away what was unpacked, once the import has copied it. */
export async function discardUnpacked(dir: string | null): Promise<void> {
  if (native === undefined || dir === null) return;
  await native.clear(dir);
}
