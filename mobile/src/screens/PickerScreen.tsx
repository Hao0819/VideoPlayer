import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { MediaGrid } from '../components/MediaGrid';
import { NoticeCard } from '../components/NoticeCard';
import { ScreenScaffold } from '../components/ScreenScaffold';
import { useI18n } from '../i18n/I18nProvider';
import type { RootStackParamList } from '../navigation/types';
import { loadMedia, type MediaItem } from '../services/mediaLibrary';
import {
  checkMediaAccess,
  openAppSettings,
  requestMediaAccess,
  type MediaAccess,
} from '../services/mediaPermissions';
import { colors, fontSize, spacing } from '../theme';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * 触发一个异步动作但不等待它。
 * 这些操作(查权限、跳设置)失败都不该让界面崩掉,所以吞掉 rejection。
 */
function fireAndForget(run: () => Promise<unknown>): void {
  run().catch(() => {});
}
type Status = 'checking' | 'loading' | 'ready' | 'error';

export function PickerScreen() {
  const navigation = useNavigation<Nav>();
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

  /** 查权限,够了就直接读 */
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
   * 从系统设置改完权限回到 App 时,重新查一遍。
   * 不这么做的话,用户去设置里放开了权限,回来界面还停在「被拒绝」。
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

  return (
    <ScreenScaffold
      title={t('picker.title')}
      description={t('picker.desc')}
      todo={tl('picker.todo')}
      actions={
        access === 'denied'
          ? undefined
          : [
              {
                label: t('picker.startImport'),
                tone: 'accent',
                onPress: () =>
                  navigation.navigate('Importing', {
                    assetIds: items.slice(0, 3).map(item => item.uri),
                    targetFolderId: null,
                    deleteOriginals: true,
                  }),
              },
            ]
      }>
      {access === 'denied' ? (
        <NoticeCard
          title={t('picker.permissionTitle')}
          body={t('picker.permissionBody')}
          actions={[
            { label: t('picker.grant'), tone: 'accent', onPress: onGrant },
            { label: t('picker.openSettings'), onPress: () => fireAndForget(openAppSettings) },
          ]}
        />
      ) : null}

      {access === 'partial' ? (
        <NoticeCard
          tone="warning"
          title={t('picker.partialTitle')}
          body={t('picker.partialBody')}
          actions={[
            {
              label: t('picker.changeSelection'),
              tone: 'accent',
              onPress: onGrant,
            },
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
            { label: t('picker.reload'), tone: 'accent', onPress: () => fireAndForget(refresh) },
          ]}
        />
      ) : null}

      {access !== 'denied' && status === 'loading' ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.muted}>{t('picker.loading')}</Text>
        </View>
      ) : null}

      {access !== 'denied' && status === 'ready' ? (
        items.length > 0 ? (
          <View style={styles.block}>
            <Text style={styles.muted}>
              {t('picker.loaded', { count: String(items.length) })}
            </Text>
            <MediaGrid items={items} />
          </View>
        ) : (
          <Text style={styles.muted}>{t('picker.empty')}</Text>
        )
      ) : null}
    </ScreenScaffold>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: spacing.md,
  },
  centered: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.lg,
  },
  muted: {
    color: colors.textSecondary,
    fontSize: fontSize.label,
  },
});
