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
type Status = 'checking' | 'idle' | 'loading' | 'ready' | 'error';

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

  /**
   * 只查权限,不读相册。
   *
   * 临时拆开:崩溃原因还没定位,把「打开本页」和「读取相册」分成两步,
   * 就能确定崩在哪一边。定位完就改回自动加载。
   */
  const refresh = useCallback(async () => {
    const level = await checkMediaAccess();
    setAccess(level);
    setItems([]);
    setStatus('idle');
  }, []);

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
    setStatus('idle');
  }, []);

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

      {access !== 'denied' && status === 'idle' ? (
        <NoticeCard
          title={t('picker.loadGallery')}
          body={t('picker.notLoaded')}
          actions={[
            {
              label: t('picker.loadGallery'),
              tone: 'accent',
              onPress: () => fireAndForget(fetchMedia),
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
