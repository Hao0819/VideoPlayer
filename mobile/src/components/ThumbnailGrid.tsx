import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type FlatListInstance,
  type LayoutChangeEvent,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  useWindowDimensions,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { formatDuration, type MediaItem } from '../services/mediaLibrary';
import { colors, fontSize, radius, spacing } from '../theme';

/** How long a press has to be held before it becomes a drag. */
const DRAG_HOLD_MS = 300;

/** How close to an edge the finger has to be for the grid to scroll itself. */
const EDGE_BAND = 90;

/** Pixels per tick while the grid scrolls itself, at roughly 60 ticks a second. */
const EDGE_STEP = 14;

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/**
 * A virtualised thumbnail grid that fills the screen.
 *
 * A FlatList rather than a map: galleries run to thousands of items and
 * mounting them all freezes the app. Page header content goes through
 * ListHeaderComponent, so it scrolls with the grid without nesting a list
 * inside a ScrollView.
 *
 * The column count is a prop because the design uses three in a folder and
 * four in the picker, where tiles are only being chosen rather than looked at.
 */
export function ThumbnailGrid({
  items,
  header,
  footer,
  empty,
  onPressItem,
  onLongPressItem,
  onReorder,
  onEndReached,
  bottomInset = 0,
  columns = 3,
  selection,
}: {
  items: readonly MediaItem[];
  header?: React.ReactElement | null;
  footer?: React.ReactElement | null;
  empty?: React.ReactElement | null;
  onPressItem?: (item: MediaItem) => void;
  /** Long press, which is how a screen without a picker enters selection. */
  onLongPressItem?: (item: MediaItem) => void;
  /**
   * Given, a long press picks a tile up and dragging it rearranges the grid;
   * this is called once, on release, with the order the user left.
   */
  onReorder?: (items: readonly MediaItem[]) => void;
  onEndReached?: () => void;
  bottomInset?: number;
  columns?: number;
  /**
   * Which items are picked, by uri, mapped to their 1-based position in the
   * selection. The design numbers the badges, so the order the user chose in
   * has to survive -- a plain set of uris would lose it.
   */
  selection?: ReadonlyMap<string, number>;
}) {
  // flex: 1/columns is what makes a FlatList row divide evenly, and the gap
  // between cells comes from columnWrapperStyle rather than a margin, so the
  // outer edges stay flush with the content padding.
  const sizing = useMemo(
    () => StyleSheet.create({ cell: { flex: 1 / columns } }),
    [columns],
  );

  // Read through a ref so the gesture callbacks do not have to be rebuilt,
  // and so a turn of the screen is picked up mid-drag.
  const { height: windowHeight } = useWindowDimensions();
  const windowHeightRef = useRef(windowHeight);
  windowHeightRef.current = windowHeight;

  const listRef = useRef<FlatListInstance>(null);
  const scrollYRef = useRef(0);
  const pitchRef = useRef<{ x: number; y: number } | null>(null);

  // What is being dragged, and where it started. A uri rather than an index,
  // because the index is exactly what moves while the drag is going on.
  const [dragUri, setDragUri] = useState<string | null>(null);
  const dragUriRef = useRef<string | null>(null);
  const startIndexRef = useRef(0);
  const startScrollRef = useRef(0);
  const fingerRef = useRef({ x: 0, y: 0 });
  const edgeTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // The order shown. It is the prop until a drag starts, and the drag's own
  // working copy until the drag ends, so the grid can reflow under the finger
  // without asking the screen above to re-read the database for every move.
  const [order, setOrder] = useState<readonly MediaItem[]>(items);
  useEffect(() => {
    if (dragUri === null) setOrder(items);
  }, [items, dragUri]);

  const onListLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const width = e.nativeEvent.layout.width;
      const gap = spacing.sm;
      const cell =
        (width - 2 * spacing.lg - (columns - 1) * gap) / columns;
      // Rows are spaced by the content gap, which is the same value, so one
      // pitch serves both directions.
      pitchRef.current = { x: cell + gap, y: cell + gap };
    },
    [columns],
  );

  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollYRef.current = e.nativeEvent.contentOffset.y;
    },
    [],
  );

  /**
   * Work out which slot the finger is over and move the dragged tile there.
   *
   * Measured in cells from where the drag began rather than from the top of
   * the list, so it needs neither the header's height nor where the first
   * cell happens to sit. The scroll travelled since the drag began is added
   * to the finger's own travel: content moving up under a still finger means
   * the same thing as the finger moving down.
   */
  const applyTarget = useCallback(() => {
    const uri = dragUriRef.current;
    const pitch = pitchRef.current;
    if (uri === null || pitch === null) return;

    const dy =
      fingerRef.current.y + (scrollYRef.current - startScrollRef.current);
    const startCol = startIndexRef.current % columns;
    const startRow = Math.floor(startIndexRef.current / columns);
    const col = clamp(
      Math.round(startCol + fingerRef.current.x / pitch.x),
      0,
      columns - 1,
    );
    const row = Math.max(0, Math.round(startRow + dy / pitch.y));

    setOrder(prev => {
      const target = clamp(row * columns + col, 0, prev.length - 1);
      const from = prev.findIndex(item => item.uri === uri);
      if (from === -1 || from === target) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      if (moved === undefined) return prev;
      next.splice(target, 0, moved);
      return next;
    });
  }, [columns]);

  const stopEdgeScroll = useCallback(() => {
    if (edgeTimerRef.current === null) return;
    clearInterval(edgeTimerRef.current);
    edgeTimerRef.current = null;
  }, []);

  // Dragging past the edge of the screen scrolls the grid, so a tile can
  // travel further than one screenful without being put down on the way.
  const runEdgeScroll = useCallback(
    (direction: -1 | 1) => {
      if (edgeTimerRef.current !== null) return;
      edgeTimerRef.current = setInterval(() => {
        const next = Math.max(0, scrollYRef.current + direction * EDGE_STEP);
        if (next === scrollYRef.current) return;
        listRef.current?.scrollToOffset({ offset: next, animated: false });
        // The scroll event that follows updates scrollYRef, but the tile has
        // to keep up with the content going past it, not only with the finger.
        applyTarget();
      }, 16);
    },
    [applyTarget],
  );

  useEffect(() => stopEdgeScroll, [stopEdgeScroll]);

  const endDrag = useCallback(() => {
    stopEdgeScroll();
    const uri = dragUriRef.current;
    dragUriRef.current = null;
    setDragUri(null);
    if (uri === null) return;
    setOrder(prev => {
      onReorder?.(prev);
      return prev;
    });
  }, [onReorder, stopEdgeScroll]);

  const renderItem = useCallback(
    ({ item, index }: ListRenderItemInfo<MediaItem>) => {
      const picked = selection?.get(item.uri);
      const dragging = dragUri === item.uri;

      const cell = (
        <Pressable
          style={[
            styles.cell,
            sizing.cell,
            picked !== undefined && styles.picked,
            dragging && styles.dragging,
          ]}
          accessibilityRole={selection ? 'checkbox' : 'imagebutton'}
          accessibilityState={
            selection ? { checked: picked !== undefined } : undefined
          }
          accessibilityLabel={item.filename}
          onPress={onPressItem ? () => onPressItem(item) : undefined}
          onLongPress={
            onLongPressItem ? () => onLongPressItem(item) : undefined
          }>
          <Image
            source={{ uri: item.uri }}
            style={styles.thumb}
            resizeMode="cover"
          />
          {item.type === 'video' && item.durationMs !== undefined ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                {formatDuration(item.durationMs)}
              </Text>
            </View>
          ) : null}
          {picked !== undefined ? (
            <View style={styles.order}>
              <Text style={styles.orderText}>{picked}</Text>
            </View>
          ) : null}
        </Pressable>
      );

      if (onReorder === undefined) return cell;

      // activateAfterLongPress is what keeps this off the list's own
      // scrolling: a quick swipe is never a drag, so the grid still scrolls
      // the way it always did.
      const pan = Gesture.Pan()
        .activateAfterLongPress(DRAG_HOLD_MS)
        .shouldCancelWhenOutside(false)
        .onStart(() => {
          dragUriRef.current = item.uri;
          startIndexRef.current = index;
          startScrollRef.current = scrollYRef.current;
          fingerRef.current = { x: 0, y: 0 };
          setDragUri(item.uri);
        })
        .onUpdate(e => {
          fingerRef.current = { x: e.translationX, y: e.translationY };
          applyTarget();
          const { absoluteY } = e;
          if (absoluteY < EDGE_BAND) runEdgeScroll(-1);
          else if (absoluteY > windowHeightRef.current - EDGE_BAND)
            runEdgeScroll(1);
          else stopEdgeScroll();
        })
        .onEnd(endDrag)
        .onFinalize(endDrag);

      return (
        <GestureDetector gesture={pan}>
          <View style={sizing.cell}>{cell}</View>
        </GestureDetector>
      );
    },
    [
      onPressItem,
      onLongPressItem,
      onReorder,
      selection,
      sizing,
      dragUri,
      applyTarget,
      runEdgeScroll,
      stopEdgeScroll,
      endDrag,
    ],
  );

  return (
    <FlatList
      ref={listRef}
      data={(dragUri === null ? items : order) as MediaItem[]}
      keyExtractor={item => item.uri}
      renderItem={renderItem}
      numColumns={columns}
      // numColumns is baked into the list's layout, so React Navigation has to
      // rebuild the list rather than re-measure it when the count changes.
      key={`cols-${columns}`}
      onLayout={onListLayout}
      onScroll={onScroll}
      scrollEventThrottle={16}
      // The grid moves itself while a tile is being dragged; letting the
      // finger scroll it as well would fight the drag.
      scrollEnabled={dragUri === null}
      // RN's types take an Element or undefined here, but not null
      ListHeaderComponent={header ?? undefined}
      ListFooterComponent={footer ?? undefined}
      ListEmptyComponent={empty ?? undefined}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.6}
      columnWrapperStyle={styles.row}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: bottomInset + spacing.xl },
      ]}
      showsVerticalScrollIndicator={false}
    />
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  row: {
    gap: spacing.sm,
  },
  cell: {
    aspectRatio: 1,
    borderRadius: radius.button - 6,
    overflow: 'hidden',
    backgroundColor: colors.card,
  },
  picked: {
    borderWidth: 3,
    borderColor: colors.accent,
  },
  // The tile being dragged. The grid reflows around it, so what this has to
  // say is only which one the finger has hold of.
  dragging: {
    opacity: 0.65,
    borderWidth: 2,
    borderColor: colors.accent,
  },
  thumb: {
    width: '100%',
    height: '100%',
  },
  badge: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  badgeText: {
    color: colors.textPrimary,
    fontSize: fontSize.caption,
    fontVariant: ['tabular-nums'],
  },
  order: {
    position: 'absolute',
    top: 6,
    right: 6,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 4,
    borderRadius: 11,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderText: {
    color: colors.onAccent,
    fontSize: fontSize.meta,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
