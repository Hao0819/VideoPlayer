import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { formatDuration, type MediaItem } from '../services/mediaLibrary';
import { colors, fontSize, radius, spacing } from '../theme';

const COLUMNS = 3;
const GAP = spacing.sm;

/**
 * 相册缩略图网格。
 *
 * 现在是一次性平铺传进来的那一页,没有虚拟化 —— 它嵌在 ScreenScaffold 的
 * ScrollView 里,放 FlatList 会触发嵌套列表告警。等 Picker 做成独立的
 * 整屏列表时换成 FlatList,见 picker.todo。
 */
export function MediaGrid({ items }: { items: readonly MediaItem[] }) {
  return (
    <View style={styles.grid}>
      {items.map(item => (
        <View key={item.uri} style={styles.cell}>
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
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
  },
  cell: {
    width: `${100 / COLUMNS}%`,
    aspectRatio: 1,
    // gap 已经占掉间距,这里把每格宽度收回来一点,避免换行
    flexBasis: `${(100 - 2 * 3) / COLUMNS}%`,
    flexGrow: 0,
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
