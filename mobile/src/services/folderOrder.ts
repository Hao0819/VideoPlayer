import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Which way round a folder reads.
 *
 * Reversing is a way of looking at a folder rather than anything about its
 * contents, so it is kept here and not as a column on the folder row --
 * Uncategorised has no row to put one on.
 *
 * It lives in its own file because three screens have to agree on it: the
 * grid, the photo viewer paging through the same folder, and the player's
 * list of what else is in it. When only the grid knew, opening a photo from
 * a reversed folder put you in a viewer that still paged the other way.
 */
const keyFor = (folderId: string) => `folder-reversed:${folderId}`;

export async function isReversed(folderId: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(keyFor(folderId))) === '1';
  } catch {
    // Which way the user last read a folder is not worth an error on screen.
    return false;
  }
}

export async function setReversed(
  folderId: string,
  reversed: boolean,
): Promise<void> {
  try {
    await AsyncStorage.setItem(keyFor(folderId), reversed ? '1' : '0');
  } catch {
    // As above: it reverts to the folder's own order next time, no worse.
  }
}

/** Apply it. Kept here so no screen has to remember which way round it goes. */
export function applyOrder<T>(items: readonly T[], reversed: boolean): readonly T[] {
  return reversed ? [...items].reverse() : items;
}
