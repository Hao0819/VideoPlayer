import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { NoticeCard } from '../components/NoticeCard';
import { ThumbnailGrid } from '../components/ThumbnailGrid';
import { useI18n } from '../i18n/I18nProvider';
import { loadMedia, type MediaItem } from '../services/mediaLibrary';
import type { RootStackParamList } from '../navigation/types';
import {
  checkMediaAccess,
  openAppSettings,
  requestMediaAccess,
  type MediaAccess,
} from '../services/mediaPermissions';
import { colors, fontSize, spacing } from '../theme';

type Status = 'checking' | 'loading' | 'ready' | 'error';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** How many items one page asks for. The first screenful plus some headroom. */
const PAGE_SIZE = 60;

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
  const navigation = useNavigation<Nav>();
  const { t, tl } = useI18n();

  const [access, setAccess] = useState<MediaAccess>('denied');
  const [status, setStatus] = useState<Status>('checking');
  const [items, setItems] = useState<readonly MediaItem[]>([]);
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  /**
   * onEndReached fires several times for one flick, and state updates do not
   * land in time to stop the repeats. A ref does, so only one page is ever in
   * flight.
   */
  const loadingMoreRef = useRef(false);

  const fetchFirstPage = useCallback(async () => {
    setStatus('loading');
    loadingMoreRef.current = false;
    try {
      const page = await loadMedia({ first: PAGE_SIZE });
      setItems(page.items);
      setCursor(page.endCursor);
      setHasMore(page.hasNextPage);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, []);

  const loadMore = useCallback(() => {
    if (loadingMoreRef.current) return;
    if (status !== 'ready' || !hasMore || cursor === undefined) return;

    loadingMoreRef.current = true;
    setLoadingMore(true);

    loadMedia({ first: PAGE_SIZE, after: cursor })
      .then(page => {
        setItems(prev => {
          // camera-roll's cursor is an offset into the MediaStore query, so a
          // photo taken mid-scroll shifts every row and can repeat an item.
          // Duplicate uris would collide as FlatList keys, hence the filter.
          const seen = new Set(prev.map(item => item.uri));
          return [...prev, ...page.items.filter(item => !seen.has(item.uri))];
        });
        setCursor(page.endCursor);
        setHasMore(page.hasNextPage);
      })
      .catch(() => {
        // One bad page is not worth emptying the screen over. Stop paging and
        // keep what is already loaded.
        setHasMore(false);
      })
      .finally(() => {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      });
  }, [cursor, hasMore, status]);

  const refresh = useCallback(async () => {
    const level = await checkMediaAccess();
    setAccess(level);
    if (level === 'denied') {
      setStatus('ready');
      setItems([]);
      setCursor(undefined);
      setHasMore(false);
      return;
    }
    await fetchFirstPage();
  }, [fetchFirstPage]);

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

  /**
   * The gallery uri doubles as the asset id until an item is imported, so it
   * is what the player and the viewer are handed.
   */
  const openItem = useCallback(
    (item: MediaItem) => {
      if (item.type === 'video') {
        navigation.navigate('Player', {
          assetId: item.uri,
          title: item.filename,
        });
      } else {
        navigation.navigate('Photo', { assetId: item.uri });
      }
    },
    [navigation],
  );

  const onGrant = useCallback(async () => {
    const level = await requestMediaAccess();
    setAccess(level);
    if (level !== 'denied') {
      await fetchFirstPage();
    }
  }, [fetchFirstPage]);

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

  const footer =
    loadingMore ? (
      <View style={styles.footer}>
        <ActivityIndicator color={colors.accent} />
        <Text style={styles.muted}>{t('picker.loadingMore')}</Text>
      </View>
    ) : items.length > 0 && !hasMore ? (
      <View style={styles.footer}>
        <Text style={styles.muted}>{t('picker.allLoaded')}</Text>
      </View>
    ) : null;

  return (
    <ThumbnailGrid
      items={items}
      header={header}
      footer={footer}
      onPressItem={openItem}
      onEndReached={loadMore}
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
  footer: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.lg,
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
