import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  LANGUAGES,
  dictionaries,
  type Lang,
  type ListKey,
  type StringKey,
} from './strings';

const STORAGE_KEY = 'settings.language';

type I18nValue = {
  lang: Lang;
  setLang: (next: Lang) => void;
  /** Read one string, optionally filling {name} placeholders */
  t: (key: StringKey, vars?: Record<string, string>) => string;
  /** Read a list of strings, such as a to-do list */
  tl: (key: ListKey) => readonly string[];
};

const I18nContext = createContext<I18nValue | null>(null);

function isLang(value: unknown): value is Lang {
  return (
    typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value)
  );
}

/**
 * Follow the system language on first launch.
 * Hermes ships Intl on Android but it is not guaranteed to be there, hence
 * the try.
 */
function detectLang(): Lang {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale;
    return locale.toLowerCase().startsWith('zh') ? 'zh' : 'en';
  } catch {
    return 'en';
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectLang);
  const [ready, setReady] = useState(false);

  // Read back the stored choice. Rendering waits for it, so the UI does not
  // flash English before switching to the saved language.
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then(saved => {
        if (active && isLang(saved)) {
          setLangState(saved);
        }
      })
      .catch(() => {
        // If it cannot be read, fall back to the system default rather than
        // holding up startup
      })
      .finally(() => {
        if (active) {
          setReady(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {
      // Failing to store it does not affect this run; the next launch just
      // falls back to the system default
    });
  }, []);

  const value = useMemo<I18nValue>(() => {
    const dict = dictionaries[lang];

    return {
      lang,
      setLang,
      t: (key, vars) => {
        const raw = dict[key];
        const text = typeof raw === 'string' ? raw : key;
        if (!vars) {
          return text;
        }
        return Object.entries(vars).reduce(
          (acc, [name, replacement]) => acc.split(`{${name}}`).join(replacement),
          text,
        );
      },
      tl: key => {
        const raw = dict[key];
        return Array.isArray(raw) ? raw : [];
      },
    };
  }, [lang, setLang]);

  if (!ready) {
    return null;
  }

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) {
    throw new Error('useI18n must be called inside I18nProvider');
  }
  return value;
}
