import { NativeModules } from 'react-native';

/** Where a file ended up. */
export type ExportDestination = 'movies' | 'pictures' | 'downloads';

type MediaExportNative = {
  exportToGallery(sourcePath: string, isVideo: boolean): Promise<string>;
};

/**
 * Writing a file back out to the phone's own storage.
 *
 * Optional, like the other native modules here: this file reloads on its own
 * while the native side only arrives with a rebuild. Missing, this answers
 * null and the caller uses the camera-roll path it used before.
 */
const native = NativeModules.MediaExport as MediaExportNative | undefined;

/** Whether the native path is there at all. */
export const canExportNatively = native !== undefined;

/**
 * Hand one file over. Resolves to where it landed, or null when this path
 * could not take it and the caller should try the old one.
 */
export async function exportFile(
  sourcePath: string,
  isVideo: boolean,
): Promise<ExportDestination | null> {
  if (native === undefined) return null;
  try {
    const where = await native.exportToGallery(sourcePath, isVideo);
    if (where === 'movies' || where === 'pictures' || where === 'downloads') {
      return where;
    }
    return null;
  } catch {
    // Android 9 and below reject outright, and so does a genuine write
    // failure. Both mean the same thing to the caller: try the other path.
    return null;
  }
}
