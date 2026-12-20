import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  View,
  type ListRenderItemInfo,
  type StyleProp,
  type ViewStyle,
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
  style,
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
   * How the reader sits in the screen.
   *
   * Passed in rather than decided here, because the bars draw over the
   * pages: the screen lays this out behind them, the same way it lays out
   * the pager. Deciding it here once cost the top bar its place at the top
   * of the screen, since a reader in the flow pushes the bars down it.
   */
  style?: StyleProp<ViewStyle>;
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
   * A page's shape, from the library if it was measured when the folder
   * was opened, otherwise from whatever this reader has found out since.
   *
   * The stored one is what makes a jump land where it was aimed: with
   * every height known before the first page is drawn, there is nothing
   * left to correct afterwards.
   */
  const ratioOf = useCallback(
    (item: MediaItem): number | undefined =>
      item.width > 0 && item.height > 0
        ? item.height / item.width
        : ratios[item.uri],
    [ratios],
  );

  /**
   * Whether every page's height is known from the library.
   *
   * Only then can the list be told where each page sits without laying any
   * of them out, which is what lets it jump straight to one instead of
   * rendering its way there. One unmeasured page and the offsets would all
   * be wrong from that page down, so it is all or nothing.
   */
  const allKnown = useMemo(
    () => items.every(item => item.width > 0 && item.height > 0),
    [items],
  );

  /**
   * Where each page starts, and how tall it is, when all of that is known.
   *
   * Added up once here rather than inside getItemLayout. FlatList asks for
   * a layout many times a scroll, and adding up every page above the one
   * being asked about would have made each answer cost more the further
   * down the folder it was -- six hundred pages turning one cheap lookup
   * into the slowest thing on the screen.
   */
  const layout = useMemo(() => {
    if (!allKnown) return null;
    const out: { length: number; offset: number }[] = [];
    let offset = 0;
    for (const item of items) {
      const length = width * (item.height / item.width);
      out.push({ length, offset });
      offset += length;
    }
    return out;
  }, [allKnown, items, width]);

  /**
   * Pages whose file has been decoded and drawn.
   *
   * Separate from the heights: Image.getSize reads a page's shape from its
   * header long before the view has the pixels, so a measured page is not
   * a page you can see yet. Only this says whether there is still a wait
   * to show.
   */
  const [loaded, setLoaded] = useState<Record<string, true>>({});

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
      if (ratioOf(item) !== undefined) continue;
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
  }, [around, items, ratioOf]);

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
    const target = Math.min(Math.max(0, jumpTo), items.length - 1);
    // Start measuring the pages around the destination before the list has
    // arrived, so the heights are in hand by the time it does.
    setAround(target);
    // Not animated. Tapping a thumbnail is a jump, and animating one across
    // hundreds of pages makes the list render every page on the way.
    listRef.current?.scrollToIndex({ index: target, animated: false });
    onJumped?.();
  }, [jumpTo, items.length, onJumped]);

  const renderPage = useCallback(
    ({ item }: ListRenderItemInfo<MediaItem>) => (
      <Pressable onPress={onTap}>
        <View
          style={[
            styles.cell,
            { width, height: width * (ratioOf(item) ?? fallback) },
          ]}>
          {/*
            Behind every page, so the wait reads as a page on its way
            rather than as a hole. Comic pages are photos and photos have
            no stored thumbnail -- only videos do -- so there is nothing
            smaller to put here first; what there is to show is that the
            reader is working. Once the page draws it covers this
            completely, which is why it needs no state of its own.
          */}
          {loaded[item.uri] === undefined ? (
            <ActivityIndicator color={colors.textSecondary} />
          ) : null}
        </View>
        <Image
          source={{ uri: item.uri }}
          style={[
            styles.page,
            {
              width,
              height: width * (ratioOf(item) ?? fallback),
            },
          ]}
          // Android fades a decoded image in over 300ms by default. On a
          // page being scrolled towards that is 300ms of it not being
          // there yet.
          fadeDuration={0}
          // The cell is already the page's own shape once measured, so the
          // image fills it exactly; before that, contain keeps an unmeasured
          // page whole inside the guess instead of cropping it.
          resizeMode={ratioOf(item) === undefined ? 'contain' : 'cover'}
          onLoad={event => {
            setLoaded(current =>
              current[item.uri] === undefined
                ? { ...current, [item.uri]: true }
                : current,
            );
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
    [width, ratioOf, loaded, fallback, onTap],
  );

  return (
    <View style={[styles.root, style]}>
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
        /*
          Only when every height came from the library. Then the list can
          be told where a page sits without laying out the ones above it,
          which is the difference between jumping to page 400 and rendering
          399 pages on the way to it.
        */
        getItemLayout={
          layout === null
            ? undefined
            : (_, at) => {
                const here = layout[at];
                return here === undefined
                  ? { length: width * fallback, offset: 0, index: at }
                  : { ...here, index: at };
              }
        }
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
  cell: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceRaised,
  },
  // Drawn over the cell it shares a size with, so the two overlap exactly
  // instead of stacking into a page of double the height.
  page: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
});
