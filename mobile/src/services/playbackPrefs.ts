import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * How the player behaves, kept between sittings.
 *
 * Not a column on anything: it is about how this person watches, not about
 * any folder or item, and it has to survive leaving the screen.
 */
const AUTOPLAY_KEY = 'autoplay-next';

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
