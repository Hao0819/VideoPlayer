import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import type { MediaItem } from '../services/mediaLibrary';
import { colors } from '../theme';

/**
 * How many pages ahead and behind to measure.
 *
 * Measuring reads the file's header, not its pixels, so it is cheap -- but
 * 666 of them at once on the way into a folder is not, and the ones far
 * from the window are not holding anything up.
 */
const MEASURE_AHEAD = 6;

/**
 * The part of a viewability token this reader uses.
 *
 * Spelled out rather than imported: react-native does not re-export
 * ViewToken, and the only field needed here is the position.
 */
type Viewable = { index: number | null | undefined };

/**
 * One scroll through a folder of pages, each at its own height.
 *
 * The pager turns a page at a time: a page is either on screen or it is
 * not. Here the pages are simply stacked, so a short drag shows the foot of
 * one and the head of the next at once, which is how a long strip is meant
 * to be read.
 *
 * Two things make that work. Each page needs a height before its file has
 * loaded, or the list would have no idea how tall its content is; and the
 * heights that arrive late must not move what is already on screen.
 */
export function ComicReader({
  items,
  width,
  height,
  initialIndex,
  jumpTo,
  onJumped,
  onIndexChange,
  onTap,
}: {
  items: readonly MediaItem[];
  width: number;
  height: number;
  /** Where the reader opens. Carried over from the page being looked at. */
  initialIndex: number;
  /**
   * A page to scroll to, set from outside -- a tap on the thumbnail strip.
   *
   * A number rather than a method on a ref, so the one way this reader is
   * driven from outside is a prop like the rest of them. Cleared through
   * onJumped, so tapping the same thumbnail twice scrolls twice.
   */
  jumpTo?: number | null;
  onJumped?: () => void;
  onIndexChange: (index: number) => void;
  onTap: () => void;
}) {
  const listRef = useRef<FlatList<MediaItem>>(null);

  /**
   * Each page's height divided by its width, once it is known.
   *
   * Kept by uri rather than by position, so it survives the list being
   * filtered or reordered underneath.
   */
  const [ratios, setRatios] = useState<Record<string, number>>({});

  /**
   * What an unmeasured page is assumed to be: the shape of the screen.
   *
   * A guess is unavoidable -- the list has to put the page somewhere before
   * its file is open -- and a screenful is the least surprising one, since
   * it is what a page fills in the pager.
   */
  const fallback = height / width;

  /**
   * The first page on screen, reported out for the counter and the strip.
   *
   * Kept in a ref as well, so the measuring window can be moved without
   * waiting for the parent to render.
   */
  const seen = useRef(initialIndex);

  // Measure a window around where the reader is. Image.getSize reads the
  // header, so this does not decode anything.
  const [around, setAround] = useState(initialIndex);
  useEffect(() => {
    let live = true;
    const from = Math.max(0, around - MEASURE_AHEAD);
    const to = Math.min(items.length - 1, around + MEASURE_AHEAD);
    for (let i = from; i <= to; i += 1) {
      const item = items[i];
      if (item === undefined) continue;
      const { uri } = item;
      if (ratios[uri] !== undefined) continue;
      Image.getSize(
        uri,
        (w, h) => {
          if (!live || w <= 0 || h <= 0) return;
          setRatios(current =>
            current[uri] === undefined ? { ...current, [uri]: h / w } : current,
          );
        },
        () => {
          // Unreadable: it keeps the fallback height and shows as a gap,
          // which is the same thing the pager does with a broken file.
        },
      );
    }
    return () => {
      live = false;
    };
  }, [around, items, ratios]);

  /**
   * Which page is being read, reported as it changes.
   *
   * FlatList will not accept a new function here after the first render,
   * so the live callback is held in a ref and this one forwards to it.
   */
  const report = useRef(onIndexChange);
  report.current = onIndexChange;

  const onViewable = useRef(({ viewableItems }: { viewableItems: Viewable[] }) => {
    const first = viewableItems[0];
    if (first?.index == null) return;
    seen.current = first.index;
    setAround(first.index);
    // Straight out, not on a timer. This fires when a page crosses the top
    // of the window, a few times a second at most -- not per frame -- and
    // the counter the parent draws from it should keep up with the thumb
    // in the user's hand.
    report.current(first.index);
  }).current;

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 10 }).current;

  useEffect(() => {
    if (jumpTo == null) return;
    listRef.current?.scrollToIndex({
      index: Math.min(Math.max(0, jumpTo), items.length - 1),
      animated: true,
    });
    onJumped?.();
  }, [jumpTo, items.length, onJumped]);

  const renderPage = useCallback(
    ({ item }: ListRenderItemInfo<MediaItem>) => (
      <Pressable onPress={onTap}>
        <Image
          source={{ uri: item.uri }}
          style={{
            width,
            height: width * (ratios[item.uri] ?? fallback),
          }}
          // The cell is already the page's own shape once measured, so the
          // image fills it exactly; before that, contain keeps an unmeasured
          // page whole inside the guess instead of cropping it.
          resizeMode={ratios[item.uri] === undefined ? 'contain' : 'cover'}
          onLoad={event => {
            // The second chance at a size, for a file getSize could not
            // open but the view could.
            const source = event.nativeEvent.source;
            if (!source || source.width <= 0 || source.height <= 0) return;
            const ratio = source.height / source.width;
            setRatios(current =>
              current[item.uri] === undefined
                ? { ...current, [item.uri]: ratio }
                : current,
            );
          }}
        />
      </Pressable>
    ),
    [width, ratios, fallback, onTap],
  );

  return (
    <View style={styles.root}>
      <FlatList
        ref={listRef}
        data={items as MediaItem[]}
        keyExtractor={item => item.uri}
        renderItem={renderPage}
        initialScrollIndex={initialIndex > 0 ? initialIndex : undefined}
        // Without getItemLayout the list cannot jump straight to a page it
        // has not laid out yet. It says so here instead of failing, and the
        // next frame it has more of the list and gets closer.
        onScrollToIndexFailed={info => {
          setTimeout(() => {
            listRef.current?.scrollToIndex({
              index: Math.min(info.index, items.length - 1),
              animated: false,
            });
          }, 50);
        }}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={viewabilityConfig}
        /*
          The whole reason the late heights are survivable. A page above the
          window going from the guessed height to its real one would
          otherwise drag the content under the reader's eyes; anchored, the
          list adjusts its offset by the same amount and nothing moves.
        */
        maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
});
