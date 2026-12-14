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
  /** 取一条文案,可带 {name} 这样的占位符 */
  t: (key: StringKey, vars?: Record<string, string>) => string;
  /** 取一组文案(待办清单那种) */
  tl: (key: ListKey) => readonly string[];
};

const I18nContext = createContext<I18nValue | null>(null);

function isLang(value: unknown): value is Lang {
  return (
    typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value)
  );
}

/**
 * 首次启动时跟随系统语言。
 * Hermes 在 Android 上带 Intl,但不保证一定可用,所以兜一层 try。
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

  // 读回上次的选择。读完才渲染,避免界面先闪一下英文再跳成中文。
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then(saved => {
        if (active && isLang(saved)) {
          setLangState(saved);
        }
      })
      .catch(() => {
        // 读不出来就用跟随系统的默认值,不打断启动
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
      // 存不进去也不影响本次使用,下次启动回到系统默认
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
    throw new Error('useI18n 必须在 I18nProvider 内部使用');
  }
  return value;
}
