import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * How media is played and read here, kept between sittings.
 *
 * Not columns on anything: these are about how this person watches and reads,
 * not about any folder or item, and they have to survive leaving the screen.
 */
const AUTOPLAY_KEY = 'autoplay-next';
const COMIC_KEY = 'comic-mode';

/**
 * Whether finishing a video starts the next one in the folder.
 *
 * On unless turned off. A folder of videos is usually watched as a run, and
 * the one case where that is wrong -- sitting down with one thing -- is the
 * one where a person is there to turn it off.
 */
export async function isAutoplayOn(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(AUTOPLAY_KEY)) !== '0';
  } catch {
    return true;
  }
}

export async function setAutoplayOn(on: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(AUTOPLAY_KEY, on ? '1' : '0');
  } catch {
    // It reverts to on next time, which is the default anyway.
  }
}

/**
 * Whether photos are read as pages: swipe up or down, or tap an edge.
 *
 * Off unless turned on. Sideways paging is what a photo viewer does, and
 * someone reading a comic is there to say so.
 */
export async function isComicOn(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(COMIC_KEY)) === '1';
  } catch {
    return false;
  }
}

export async function setComicOn(on: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(COMIC_KEY, on ? '1' : '0');
  } catch {
    // It reverts to off next time, which is the default anyway.
  }
}
