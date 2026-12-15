import React, { useCallback } from 'react';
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

const COLUMNS = 3;

/**
 * A virtualised thumbnail grid that fills the screen.
 *
 * A FlatList rather than a map: galleries run to thousands of items and
 * mounting them all freezes the app. Page header content goes through
 * ListHeaderComponent, so it scrolls with the grid without nesting a list
 * inside a ScrollView.
 */
export function ThumbnailGrid({
  items,
  header,
  footer,
  empty,
  onPressItem,
  onEndReached,
  bottomInset = 0,
}: {
  items: readonly MediaItem[];
  header?: React.ReactElement | null;
  footer?: React.ReactElement | null;
  empty?: React.ReactElement | null;
  onPressItem?: (item: MediaItem) => void;
  onEndReached?: () => void;
  bottomInset?: number;
}) {
  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<MediaItem>) => (
      <Pressable
        style={styles.cell}
        accessibilityRole="imagebutton"
        accessibilityLabel={item.filename}
        onPress={onPressItem ? () => onPressItem(item) : undefined}>
        <Image source={{ uri: item.uri }} style={styles.thumb} resizeMode="cover" />
        {item.type === 'video' && item.durationMs !== undefined ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{formatDuration(item.durationMs)}</Text>
          </View>
        ) : null}
      </Pressable>
    ),
    [onPressItem],
  );

  return (
    <FlatList
      data={items as MediaItem[]}
      keyExtractor={item => item.uri}
      renderItem={renderItem}
      numColumns={COLUMNS}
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
    flex: 1 / COLUMNS,
    aspectRatio: 1,
    borderRadius: radius.button - 6,
    overflow: 'hidden',
    backgroundColor: colors.card,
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
});
