import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ThumbnailGrid } from '../components/ThumbnailGrid';
import { useI18n } from '../i18n/I18nProvider';
import { loadFolderContents } from '../services/library';
import type { MediaItem } from '../services/mediaLibrary';
import { MIN_TOUCH, colors, fontSize, spacing } from '../theme';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Folder'>;

/**
 * 3 Folder contents.
 *
 * Reads the folder's own assets. Until the import flow lands every folder is
 * empty, and the empty state says exactly that rather than standing in for
 * content that does not exist.
 *
 * Still to come, and listed in folder.todo: multi-select with the bottom
 * action bar, "move to", "export to gallery", and the folder's own rename and
 * delete -- the design has no artboard for those two, so they are not invented
 * here.
 */
export function FolderScreen({ route, navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { folderId, name } = route.params;
  const { t } = useI18n();

  const [items, setItems] = useState<readonly MediaItem[]>([]);
  const [videoCount, setVideoCount] = useState(0);
  const [photoCount, setPhotoCount] = useState(0);
  const [failed, setFailed] = useState(false);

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
      return () => {
        cancelled = true;
      };
    }, [folderId]),
  );

  const openItem = useCallback(
    (item: MediaItem) => {
      if (item.type === 'video') {
        navigation.navigate('Player', {
          assetId: item.uri,
          title: item.filename,
        });
      } else {
        navigation.navigate('Photo', { assetId: item.uri, folderId });
      }
    },
    [navigation, folderId],
  );

  const header = (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <Pressable
          onPress={navigation.goBack}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}>
          <Text style={styles.icon}>‹</Text>
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>
          {name}
        </Text>
        <View style={styles.iconButton} />
      </View>
      <Text style={styles.meta}>
        {t('folder.counts', {
          videos: String(videoCount),
          photos: String(photoCount),
        })}
      </Text>
    </View>
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <ThumbnailGrid
        items={items}
        header={header}
        onPressItem={openItem}
        bottomInset={insets.bottom}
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
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    color: colors.textPrimary,
    fontSize: 30,
    lineHeight: 34,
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
});
