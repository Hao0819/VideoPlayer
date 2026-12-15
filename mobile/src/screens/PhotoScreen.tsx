import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type FlatListInstance,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useI18n } from '../i18n/I18nProvider';
import { setFolderCover } from '../db';
import { UNCATEGORISED_ID, loadFolderContents } from '../services/library';
import type { MediaItem } from '../services/mediaLibrary';
import { MIN_TOUCH, colors, fontSize, radius, spacing } from '../theme';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Photo'>;

const THUMB = 48;

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatDate(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * 8 Photo viewer.
 *
 * Shows the whole folder, not one photo: the main area pages sideways and the
 * strip at the bottom follows, because a viewer that can only show the item
 * you tapped makes you go back for every next one.
 *
 * Pinch to zoom is not here. It needs Reanimated, which is a native
 * dependency and another rebuild, so it is left until something else needs
 * one too.
 */
export function PhotoScreen({ route, navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { t } = useI18n();
  const { assetId, folderId } = route.params;

  const [items, setItems] = useState<readonly MediaItem[]>([]);
  const [index, setIndex] = useState(0);
  const [chrome, setChrome] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** Pixel size per uri, read from the file; the database does not store it. */
  const [sizes, setSizes] = useState<Record<string, string>>({});

  // The ref types are the instance types, not the components: both are
  // function components in React Native 0.89 and a component type has none of
  // the imperative methods on it.
  const pagerRef = useRef<FlatListInstance>(null);
  const stripRef = useRef<ScrollViewInstance>(null);
  /** Set once, so a later re-read does not drag the user back to the start. */
  const positioned = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      loadFolderContents(folderId)
        .then(next => {
          if (cancelled) return;
          const photos = next.items.filter(item => item.type === 'photo');
          setItems(photos);
          if (!positioned.current) {
            const at = photos.findIndex(item => item.assetId === assetId);
            if (at >= 0) setIndex(at);
            positioned.current = true;
          }
        })
        .catch(() => {
          if (!cancelled) setItems([]);
        });
      return () => {
        cancelled = true;
      };
    }, [folderId, assetId]),
  );

  // Jump to the opened photo once the list has it. scrollToIndex before the
  // row exists throws, so it waits for the data.
  useEffect(() => {
    if (items.length > index) {
      pagerRef.current?.scrollToIndex({ index, animated: false });
    }
    // Only when the data arrives: a scroll by the user already moved the list,
    // and re-scrolling it here would fight them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length]);

  const current = items[index];

  // Pixel dimensions come from the file, not the row -- nothing stores them.
  useEffect(() => {
    if (!current || sizes[current.uri] !== undefined) return;
    Image.getSize(
      current.uri,
      (w, h) => setSizes(prev => ({ ...prev, [current.uri]: `${w} × ${h}` })),
      () => setSizes(prev => ({ ...prev, [current.uri]: '' })),
    );
  }, [current, sizes]);

  const onScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const next = Math.round(event.nativeEvent.contentOffset.x / width);
      if (next !== index) setIndex(next);
    },
    [index, width],
  );

  // Keep the active thumbnail on screen as the main area pages.
  useEffect(() => {
    stripRef.current?.scrollTo({
      x: Math.max(0, (THUMB + spacing.sm) * index - width / 2 + THUMB),
      animated: true,
    });
  }, [index, width]);

  const onSetCover = useCallback(() => {
    setMenuOpen(false);
    if (!current?.assetId) return;
    setFolderCover(folderId, current.assetId)
      .then(() => setNote(t('photo.coverSet')))
      .catch(() => setNote(t('photo.coverFailed')));
  }, [current, folderId, t]);

  const onMove = useCallback(() => {
    setMenuOpen(false);
    if (!current?.assetId) return;
    navigation.navigate('MoveTo', {
      assetIds: [current.assetId],
      fromFolderId: folderId,
    });
  }, [current, folderId, navigation]);

  const renderPage = useCallback(
    ({ item }: ListRenderItemInfo<MediaItem>) => (
      <Pressable
        style={[styles.page, { width }]}
        onPress={() => setChrome(on => !on)}
        accessibilityRole="imagebutton"
        accessibilityLabel={item.filename}>
        <Image
          source={{ uri: item.uri }}
          style={styles.image}
          resizeMode="contain"
        />
      </Pressable>
    ),
    [width],
  );

  const meta = current
    ? [
        sizes[current.uri] || null,
        current.size !== undefined ? formatBytes(current.size) : null,
        current.createdAt !== undefined ? formatDate(current.createdAt) : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  // A cover belongs to a real folder row. Uncategorised is the absence of
  // one, so there is nothing to set a cover on.
  const canSetCover = folderId !== UNCATEGORISED_ID && current?.assetId;

  return (
    <View style={styles.root}>
      <StatusBar hidden />

      <FlatList
        ref={pagerRef}
        data={items as MediaItem[]}
        keyExtractor={item => item.uri}
        renderItem={renderPage}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScrollEnd}
        getItemLayout={(_, i) => ({
          length: width,
          offset: width * i,
          index: i,
        })}
        style={styles.pager}
      />

      {chrome ? (
        <View style={[styles.topBar, { paddingTop: insets.top + spacing.sm }]}>
          <Pressable
            onPress={navigation.goBack}
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
            style={styles.iconButton}>
            <Text style={styles.iconGlyph}>‹</Text>
          </Pressable>

          <Text numberOfLines={1} style={styles.title}>
            {current?.filename ?? ''}
          </Text>

          <Pressable
            onPress={() => setMenuOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={t('common.moreActions')}
            style={styles.iconButton}>
            <Text style={styles.iconGlyph}>⋯</Text>
          </Pressable>
        </View>
      ) : null}

      {chrome ? (
        <View
          style={[
            styles.bottomBar,
            { paddingBottom: insets.bottom + spacing.md },
          ]}>
          <Text style={styles.meta} numberOfLines={1}>
            {note ?? meta}
          </Text>

          <ScrollView
            ref={stripRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.strip}>
            {items.map((item, i) => (
              <Pressable
                key={item.uri}
                onPress={() => {
                  setIndex(i);
                  pagerRef.current?.scrollToIndex({ index: i, animated: true });
                }}
                accessibilityRole="button"
                accessibilityLabel={item.filename}>
                <Image
                  source={{ uri: item.uri }}
                  style={[styles.thumb, i === index && styles.thumbActive]}
                />
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      <Modal
        visible={menuOpen}
        animationType="fade"
        transparent
        onRequestClose={() => setMenuOpen(false)}>
        <Pressable
          style={styles.scrim}
          onPress={() => setMenuOpen(false)}
          accessibilityRole="button"
          accessibilityLabel={t('common.cancel')}
        />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.xl }]}>
          {canSetCover ? (
            <Pressable
              onPress={onSetCover}
              style={styles.sheetRow}
              accessibilityRole="button">
              <Text style={styles.sheetLabel}>{t('photo.setCover')}</Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={onMove}
            style={styles.sheetRow}
            accessibilityRole="button">
            <Text style={styles.sheetLabel}>{t('photo.moveTo')}</Text>
          </Pressable>
          <Pressable
            onPress={() => setMenuOpen(false)}
            style={styles.sheetRow}
            accessibilityRole="button">
            <Text style={styles.sheetCancel}>{t('common.cancel')}</Text>
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
  },
  pager: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  page: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.sm,
    backgroundColor: 'rgba(14,16,20,0.72)',
  },
  iconButton: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconGlyph: {
    color: colors.textPrimary,
    fontSize: 28,
    lineHeight: 32,
  },
  title: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: fontSize.heading,
    fontWeight: '600',
  },
  bottomBar: {
    marginTop: 'auto',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.md,
    backgroundColor: 'rgba(14,16,20,0.72)',
  },
  meta: {
    color: colors.textSecondary,
    fontSize: fontSize.caption,
  },
  strip: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: radius.button - 6,
    backgroundColor: colors.card,
  },
  thumbActive: {
    borderWidth: 2,
    borderColor: colors.accent,
  },
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
  },
  sheet: {
    paddingTop: spacing.sm,
    paddingHorizontal: 20,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    backgroundColor: colors.card,
  },
  sheetRow: {
    minHeight: 52,
    justifyContent: 'center',
  },
  sheetLabel: {
    color: colors.textPrimary,
    fontSize: fontSize.body,
    fontWeight: '500',
  },
  sheetCancel: {
    color: colors.textSecondary,
    fontSize: fontSize.body,
  },
});
