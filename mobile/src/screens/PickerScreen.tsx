import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NoticeCard } from '../components/NoticeCard';
import { ThumbnailGrid } from '../components/ThumbnailGrid';
import { useI18n } from '../i18n/I18nProvider';
import { loadMedia, type MediaItem } from '../services/mediaLibrary';
import {
  checkMediaAccess,
  openAppSettings,
  requestMediaAccess,
  type MediaAccess,
} from '../services/mediaPermissions';
import { colors, fontSize, spacing } from '../theme';

type Status = 'checking' | 'loading' | 'ready' | 'error';

/**
 * Fire an async action without waiting for it.
 * None of these (checking permission, opening settings) should take the UI
 * down when they fail, so the rejection is swallowed.
 */
function fireAndForget(run: () => Promise<unknown>): void {
  run().catch(() => {});
}

export function PickerScreen() {
  const insets = useSafeAreaInsets();
  const { t, tl } = useI18n();

  const [access, setAccess] = useState<MediaAccess>('denied');
  const [status, setStatus] = useState<Status>('checking');
  const [items, setItems] = useState<readonly MediaItem[]>([]);

  const fetchMedia = useCallback(async () => {
    setStatus('loading');
    try {
      const page = await loadMedia({ first: 60 });
      setItems(page.items);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, []);

  const refresh = useCallback(async () => {
    const level = await checkMediaAccess();
    setAccess(level);
    if (level === 'denied') {
      setStatus('ready');
      setItems([]);
      return;
    }
    await fetchMedia();
  }, [fetchMedia]);

  useEffect(() => {
    fireAndForget(refresh);
  }, [refresh]);

  /**
   * Re-check when the app comes back from system settings.
   * Without this, a user who grants access there returns to a screen still
   * showing "access denied".
   */
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        fireAndForget(refresh);
      }
    });
    return () => sub.remove();
  }, [refresh]);

  const onGrant = useCallback(async () => {
    const level = await requestMediaAccess();
    setAccess(level);
    if (level !== 'denied') {
      await fetchMedia();
    }
  }, [fetchMedia]);

  const header = (
    <View style={styles.header}>
      <Text style={styles.heading}>{t('picker.title')}</Text>
      <Text style={styles.muted}>{t('picker.desc')}</Text>

      {access === 'denied' ? (
        <NoticeCard
          title={t('picker.permissionTitle')}
          body={t('picker.permissionBody')}
          actions={[
            { label: t('picker.grant'), tone: 'accent', onPress: onGrant },
            {
              label: t('picker.openSettings'),
              onPress: () => fireAndForget(openAppSettings),
            },
          ]}
        />
      ) : null}

      {access === 'partial' ? (
        <NoticeCard
          tone="warning"
          title={t('picker.partialTitle')}
          body={t('picker.partialBody')}
          actions={[
            { label: t('picker.changeSelection'), tone: 'accent', onPress: onGrant },
            {
              label: t('picker.allowAll'),
              onPress: () => fireAndForget(openAppSettings),
            },
          ]}
        />
      ) : null}

      {status === 'error' ? (
        <NoticeCard
          title={t('picker.errorTitle')}
          body={t('picker.deniedBody')}
          actions={[
            {
              label: t('picker.reload'),
              tone: 'accent',
              onPress: () => fireAndForget(refresh),
            },
          ]}
        />
      ) : null}

      {access !== 'denied' && status === 'loading' ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.muted}>{t('picker.loading')}</Text>
        </View>
      ) : null}

      {access !== 'denied' && status === 'ready' && items.length > 0 ? (
        <Text style={styles.muted}>
          {t('picker.loaded', { count: String(items.length) })}
        </Text>
      ) : null}

      <View style={styles.todoBlock}>
        <Text style={styles.todoLabel}>{t('common.todo')}</Text>
        {tl('picker.todo').map(line => (
          <Text key={line} style={styles.todoLine}>
            · {line}
          </Text>
        ))}
      </View>
    </View>
  );

  return (
    <ThumbnailGrid
      items={items}
      header={header}
      bottomInset={insets.bottom}
      empty={
        access !== 'denied' && status === 'ready' ? (
          <Text style={styles.muted}>{t('picker.empty')}</Text>
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  header: {
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
    gap: spacing.md,
  },
  heading: {
    color: colors.textPrimary,
    fontSize: fontSize.display,
    lineHeight: 34,
    fontWeight: '700',
  },
  centered: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.lg,
  },
  muted: {
    color: colors.textSecondary,
    fontSize: fontSize.label,
    lineHeight: 20,
  },
  todoBlock: {
    gap: 2,
  },
  todoLabel: {
    color: colors.textSecondary,
    fontSize: fontSize.caption,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  todoLine: {
    color: colors.textSecondary,
    fontSize: fontSize.meta,
    lineHeight: 18,
  },
});
