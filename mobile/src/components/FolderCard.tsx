import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Folder } from '../services/library';
import { colors, fontSize, radius, spacing } from '../theme';

const COVER_SLOTS = 4;

/** Folder card: a 2x2 cover collage, name and count, lock badge when private */
export function FolderCard({
  folder,
  countLabel,
  lockedLabel,
  onPress,
}: {
  folder: Folder;
  countLabel: string;
  lockedLabel: string;
  onPress: () => void;
}) {
  const slots = Array.from(
    { length: COVER_SLOTS },
    (_, i) => folder.coverUris[i],
  );

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.cover}>
        {slots.map((uri, index) => (
          <View
            // Four fixed slots: the position is the identity, so the index is
            // the right key here
            key={index}
            style={styles.slot}>
            {uri ? (
              <Image source={{ uri }} style={styles.slotImage} resizeMode="cover" />
            ) : null}
          </View>
        ))}

        {folder.locked ? (
          <View style={styles.lock} accessibilityLabel={lockedLabel} accessible>
            <View style={styles.lockBody} />
            <View style={styles.lockShackle} />
          </View>
        ) : null}
      </View>

      <View style={styles.body}>
        <Text style={styles.name} numberOfLines={1}>
          {folder.name}
        </Text>
        <Text style={styles.count}>{countLabel}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radius.card,
    overflow: 'hidden',
  },
  pressed: {
    opacity: 0.75,
  },
  cover: {
    height: 96,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 2,
    backgroundColor: colors.background,
  },
  slot: {
    width: '49%',
    height: 47,
    backgroundColor: colors.border,
  },
  slotImage: {
    width: '100%',
    height: '100%',
  },
  lock: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(14,16,20,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockBody: {
    width: 14,
    height: 9,
    borderRadius: 2,
    marginTop: 4,
    backgroundColor: colors.textPrimary,
  },
  lockShackle: {
    position: 'absolute',
    top: 6,
    width: 8,
    height: 6,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    borderWidth: 1.6,
    borderBottomWidth: 0,
    borderColor: colors.textPrimary,
  },
  body: {
    padding: spacing.md,
    paddingTop: 10,
  },
  name: {
    color: colors.textPrimary,
    fontSize: fontSize.body,
    fontWeight: '600',
  },
  count: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: fontSize.meta,
  },
});
