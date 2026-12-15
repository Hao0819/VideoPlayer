import React, { useCallback, useMemo } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { formatDuration, type MediaItem } from '../services/mediaLibrary';
import { colors, fontSize, radius, spacing } from '../theme';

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

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<MediaItem>) => {
      const picked = selection?.get(item.uri);
      return (
        <Pressable
          style={[styles.cell, sizing.cell, picked !== undefined && styles.picked]}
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
            source={{ uri: item.thumbUri ?? item.uri }}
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
    },
    [onPressItem, onLongPressItem, selection, sizing],
  );

  return (
    <FlatList
      data={items as MediaItem[]}
      keyExtractor={item => item.uri}
      renderItem={renderItem}
      numColumns={columns}
      // numColumns is baked into the list's layout, so React Navigation has to
      // rebuild the list rather than re-measure it when the count changes.
      key={`cols-${columns}`}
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
