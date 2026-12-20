import { useCallback, useState } from 'react';
import { authenticate, lockStatus } from '../services/biometric';
import { useI18n } from '../i18n/I18nProvider';

/** All a lock needs to know about a folder. */
type Lockable = { locked: boolean };

/**
 * Open a folder, asking the phone to check who it is first when it is locked.
 *
 * Shared by the library and the folder screen, which both list folders that
 * may be locked. It used to live only in the library, and when folders
 * learned to hold folders a locked one listed inside another would have
 * opened on a tap with nothing asked.
 *
 * The check runs where the user already is. An earlier version pushed a
 * screen that ran the check and then replaced itself with the folder; that
 * screen was on display for a moment after the phone's credential screen
 * came down and before the folder was ready -- a page about not being let
 * in, flashing up right after being let in. The prompt opens over the list
 * instead, and nothing is navigated to until it says yes.
 *
 * [enter] is what to do once the folder may be opened; [nameOf] names it in
 * the prompt. `notice` is why the last attempt did not go through, and
 * carries the folder when the way forward is to open it without a check.
 */
export function useFolderUnlock<T extends Lockable>(
  enter: (folder: T) => void,
  nameOf: (folder: T) => string,
): {
  open: (folder: T) => Promise<void>;
  notice: { body: string; open?: T } | null;
  clearNotice: () => void;
} {
  const { t } = useI18n();
  const [notice, setNotice] = useState<{ body: string; open?: T } | null>(null);

  const clearNotice = useCallback(() => setNotice(null), []);

  const open = useCallback(
    async (folder: T) => {
      if (!folder.locked) {
        setNotice(null);
        enter(folder);
        return;
      }

      setNotice(null);

      if ((await lockStatus()) !== 'ok') {
        // Nothing left to check against -- the screen lock was taken off
        // after this folder was locked. Refusing would shut the folder for
        // good, since the way to remove its lock is inside it.
        setNotice({ body: t('library.lockUncheckable'), open: folder });
        return;
      }

      const outcome = await authenticate(
        t('unlock.promptTitle'),
        t('unlock.promptSubtitle', { name: nameOf(folder) }),
        t('common.cancel'),
      );

      if (outcome === 'ok') {
        setNotice(null);
        enter(folder);
        return;
      }

      setNotice({
        body:
          outcome === 'refused'
            ? t('unlock.refused')
            : outcome === 'lockout'
              ? t('unlock.lockout')
              : // The system withdraws the prompt whenever the app stops. It
                // is no verdict on the user, so it does not say the check
                // failed -- but it does say something, or a tap that led
                // nowhere would look like the folder was broken.
                outcome === 'interrupted'
                ? t('unlock.interrupted')
                : t('unlock.failedCode', { code: String(outcome.failed) }),
      });
    },
    [enter, nameOf, t],
  );

  return { open, notice, clearNotice };
}
