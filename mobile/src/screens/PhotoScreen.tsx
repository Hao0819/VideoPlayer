import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Image,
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
import { ActionSheet, type SheetAction } from '../components/ActionSheet';
import { ComicReader } from '../components/ComicReader';
import { ZoomablePhoto } from '../components/ZoomablePhoto';
import { useI18n } from '../i18n/I18nProvider';
import { isComicOn, isStripOn, setComicOn, setStripOn } from '../services/playbackPrefs';
import { setFolderCover } from '../db';
import { UNCATEGORISED_ID, loadFolderContents } from '../services/library';
import { applyOrder, isReversed } from '../services/folderOrder';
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
 * Pinch to zoom lives in ZoomablePhoto, a page at a time. The pager stops
 * taking sideways drags while a photo is zoomed in, or dragging the picture
 * would turn the page instead of moving it.
 */
export function PhotoScreen({ route, navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { t } = useI18n();
  const { assetId, folderId } = route.params;

  const [items, setItems] = useState<readonly MediaItem[]>([]);
  const [index, setIndex] = useState(0);
  const [chrome, setChrome] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /**
   * Whether the photo on screen is zoomed in.
   *
   * The pager has to stop taking sideways drags while it is, or dragging a
   * blown-up photo would turn the page instead of moving the picture.
   */
  const [zoomed, setZoomed] = useState(false);

  /**
   * Read as pages rather than paged sideways.
   *
   * A swipe up goes on and a swipe down goes back, the way a vertical pager
   * moves. The edges read the other way round, as a direction of travel:
   * left is back and right is on. Sideways swiping keeps working as well,
   * because the photo's vertical gesture stands aside for it rather than
   * taking every drag.
   */
  const [comic, setComic] = useState(false);
  /** Comic mode as one continuous strip rather than a page at a time. */
  const [strip, setStrip] = useState(true);
  /** A page the thumbnail strip has asked the reader to scroll to. */
  const [jumpTo, setJumpTo] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    isComicOn()
      .then(on => {
        if (live) setComic(on);
      })
      .catch(() => {
        // Left off, which is the default.
      });
    isStripOn()
      .then(on => {
        if (live) setStrip(on);
      })
      .catch(() => {
        // Left off, which is the default.
      });
    return () => {
      live = false;
    };
  }, []);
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
      Promise.all([loadFolderContents(folderId), isReversed(folderId)])
        .then(([next, reversed]) => {
          if (cancelled) return;
          // Swiping through a folder has to go the way the folder reads, or
          // the next photo here is not the next one in the grid you came from.
          const photos = applyOrder(
            next.items.filter(item => item.type === 'photo'),
            reversed,
          );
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
      if (next !== index) {
        setIndex(next);
        // The page that was zoomed is no longer the active one and resets
        // itself, but the pager is told here: waiting for the child to call
        // back would leave it unable to scroll for a frame.
        setZoomed(false);
      }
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

  const toggleChrome = useCallback(() => setChrome(on => !on), []);
  const onJumped = useCallback(() => setJumpTo(null), []);

  /**
   * Turn one page.
   *
   * The index is set here rather than left to onMomentumScrollEnd, which does
   * not reliably report a scroll this code started rather than a finger.
   */
  const goTo = useCallback(
    (delta: number) => {
      const next = Math.min(items.length - 1, Math.max(0, index + delta));
      if (next === index) return;
      setIndex(next);
      setZoomed(false);
      pagerRef.current?.scrollToIndex({ index: next, animated: true });
    },
    [index, items.length],
  );

  const goPrevious = useCallback(() => goTo(-1), [goTo]);
  const goNext = useCallback(() => goTo(1), [goTo]);

  const renderPage = useCallback(
    ({ item, index: at }: ListRenderItemInfo<MediaItem>) => (
      <ZoomablePhoto
        uri={item.uri}
        width={width}
        height={height}
        active={at === index}
        onTap={toggleChrome}
        onZoomChange={setZoomed}
        onPrevious={comic ? goPrevious : undefined}
        onNext={comic ? goNext : undefined}
      />
    ),
    [width, height, index, toggleChrome, comic, goPrevious, goNext],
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
  const menuActions: SheetAction[] = [];
  if (current?.assetId && folderId !== UNCATEGORISED_ID) {
    menuActions.push({ label: t('photo.setCover'), onPress: onSetCover });
  }
  if (current?.assetId) {
    menuActions.push({ label: t('photo.moveTo'), onPress: onMove });
  }
  // Only while comic mode is on. A folder of unrelated photographs read
  // end to end as one strip is not a photo viewer any more, and offering
  // it there would say that it is.
  if (comic) {
    menuActions.push({
      label: t('photo.stripMode'),
      selected: strip,
      onPress: () => {
        const next = !strip;
        setStrip(next);
        setMenuOpen(false);
        setStripOn(next).catch(() => {
          // It is on for this sitting either way; only remembering failed.
        });
      },
    });
  }
  menuActions.push({
    label: t('common.comicMode'),
    selected: comic,
    onPress: () => {
      const next = !comic;
      setComic(next);
      setMenuOpen(false);
      setComicOn(next).catch(() => {
        // It is on for this sitting either way; only remembering it failed.
      });
    },
  });

  return (
    <View style={styles.root}>
      <StatusBar hidden />

      {/*
        Held back until the folder has been read. The reader is told where
        to open once, when it mounts, and until the photos are in hand that
        answer is 0 -- which would drop the reader at page one of six
        hundred whatever page was tapped to get here.
      */}
      {comic && strip && items.length > 0 ? (
        <ComicReader
          style={styles.pager}
          items={items}
          width={width}
          height={height}
          initialIndex={index}
          jumpTo={jumpTo}
          onJumped={onJumped}
          onIndexChange={setIndex}
          onTap={toggleChrome}
        />
      ) : (
      <FlatList
        ref={pagerRef}
        data={items as MediaItem[]}
        keyExtractor={item => item.uri}
        renderItem={renderPage}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScrollEnd}
        scrollEnabled={!zoomed}
        getItemLayout={(_, i) => ({
          length: width,
          offset: width * i,
          index: i,
        })}
        style={styles.pager}
      />
      )}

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
                  if (comic && strip) setJumpTo(i);
                  else {
                    pagerRef.current?.scrollToIndex({
                      index: i,
                      animated: true,
                    });
                  }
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

      <ActionSheet
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        actions={menuActions}
      />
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
});
