import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ThumbnailGrid } from '../components/ThumbnailGrid';
import { useI18n } from '../i18n/I18nProvider';
import { loadFolderContents } from '../services/library';
import type { MediaItem } from '../services/mediaLibrary';
import { MIN_TOUCH, colors, fontSize, radius, spacing } from '../theme';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Folder'>;

/**
 * 3 Folder contents.
 *
 * Two modes. Normally a tap opens the item; a long press turns on selection,
 * after which a tap picks and unpicks and the bar at the bottom acts on what
 * is picked. Long press rather than a permanent "select" button, because
 * opening something is what people do here most of the time.
 *
 * Still to come: "export to gallery" and delete, which the design puts in the
 * same bar, and the folder's own rename and delete, which have no artboard.
 */
export function FolderScreen({ route, navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { folderId, name } = route.params;
  const { t } = useI18n();

  const [items, setItems] = useState<readonly MediaItem[]>([]);
  const [videoCount, setVideoCount] = useState(0);
  const [photoCount, setPhotoCount] = useState(0);
  const [failed, setFailed] = useState(false);

  /** Picked asset ids, in the order picked; empty means normal mode. */
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [selecting, setSelecting] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      loadFolderContents(folderId)
        .then(next => {
          if (cancelled) return;
          setItems(next.items);
          setVideoCount(next.videoCount);
          setPhotoCount(next.photoCount);
          setFailed(false);
        })
        .catch(() => {
          if (cancelled) return;
          setItems([]);
          setFailed(true);
        });
      // Coming back from a move, what was picked has left this folder, so
      // the selection is dropped rather than left pointing at absent rows.
      setSelected([]);
      setSelecting(false);
      return () => {
        cancelled = true;
      };
    }, [folderId]),
  );

  /** Keyed by uri, because that is what the grid draws its badges from. */
  const selection = useMemo(() => {
    if (!selecting) return undefined;
    const order = new Map<string, number>();
    selected.forEach((id, i) => {
      const item = items.find(entry => entry.assetId === id);
      if (item) order.set(item.uri, i + 1);
    });
    return order;
  }, [selecting, selected, items]);

  const toggle = useCallback((item: MediaItem) => {
    const id = item.assetId;
    if (!id) return;
    setSelected(prev =>
      prev.includes(id) ? prev.filter(entry => entry !== id) : [...prev, id],
    );
  }, []);

  const onPressItem = useCallback(
    (item: MediaItem) => {
      if (selecting) {
        toggle(item);
        return;
      }
      if (item.type === 'video') {
        navigation.navigate('Player', {
          assetId: item.uri,
          title: item.filename,
        });
      } else if (item.assetId) {
        navigation.navigate('Photo', { assetId: item.assetId, folderId });
      }
    },
    [selecting, toggle, navigation, folderId],
  );

  const onLongPressItem = useCallback(
    (item: MediaItem) => {
      if (selecting) return;
      setSelecting(true);
      toggle(item);
    },
    [selecting, toggle],
  );

  const endSelecting = useCallback(() => {
    setSelecting(false);
    setSelected([]);
  }, []);

  const header = (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <Pressable
          onPress={selecting ? endSelecting : navigation.goBack}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel={selecting ? t('common.cancel') : t('common.back')}>
          <Text style={selecting ? styles.cancel : styles.icon}>
            {selecting ? t('common.cancel') : '‹'}
          </Text>
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>
          {selecting
            ? t('folder.selectedCount', { count: String(selected.length) })
            : name}
        </Text>
        <View style={styles.iconButton} />
      </View>
      {selecting ? (
        <Text style={styles.meta}>{t('folder.selectHint')}</Text>
      ) : (
        <Text style={styles.meta}>
          {t('folder.counts', {
            videos: String(videoCount),
            photos: String(photoCount),
          })}
        </Text>
      )}
    </View>
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <ThumbnailGrid
        items={items}
        header={header}
        selection={selection}
        onPressItem={onPressItem}
        onLongPressItem={onLongPressItem}
        bottomInset={insets.bottom + (selecting ? 96 : 0)}
        empty={
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>
              {failed ? t('folder.errorTitle') : t('folder.emptyTitle')}
            </Text>
            <Text style={styles.muted}>
              {failed ? t('folder.errorBody') : t('folder.emptyBody')}
            </Text>
          </View>
        }
      />

      {selecting ? (
        <View style={[styles.bar, { paddingBottom: insets.bottom + spacing.md }]}>
          <Pressable
            onPress={() =>
              navigation.navigate('MoveTo', {
                assetIds: [...selected],
                fromFolderId: folderId,
              })
            }
            disabled={selected.length === 0}
            style={[
              styles.action,
              selected.length === 0 && styles.actionDisabled,
            ]}
            accessibilityRole="button">
            <Text style={styles.actionLabel}>{t('folder.moveSelection')}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    paddingBottom: spacing.md,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
  },
  iconButton: {
    minWidth: MIN_TOUCH,
    height: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    color: colors.textPrimary,
    fontSize: 30,
    lineHeight: 34,
  },
  cancel: {
    color: colors.accent,
    fontSize: fontSize.body,
    fontWeight: '500',
  },
  title: {
    flex: 1,
    minWidth: 0,
    textAlign: 'center',
    color: colors.textPrimary,
    fontSize: fontSize.heading,
    fontWeight: '600',
  },
  meta: {
    paddingTop: spacing.xs,
    paddingHorizontal: 20,
    color: colors.textSecondary,
    fontSize: fontSize.label,
    lineHeight: 18,
  },
  emptyCard: {
    margin: 20,
    padding: spacing.lg,
    borderRadius: 14,
    backgroundColor: colors.card,
    gap: spacing.xs,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: fontSize.body,
    fontWeight: '600',
  },
  muted: {
    color: colors.textSecondary,
    fontSize: fontSize.label,
    lineHeight: 20,
  },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: spacing.md,
    paddingHorizontal: 20,
    backgroundColor: colors.tabBar,
    borderTopWidth: 1,
    borderTopColor: '#232830',
  },
  action: {
    height: 48,
    borderRadius: radius.button,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionDisabled: {
    opacity: 0.4,
  },
  actionLabel: {
    color: colors.onAccent,
    fontSize: 16,
    fontWeight: '600',
  },
});
