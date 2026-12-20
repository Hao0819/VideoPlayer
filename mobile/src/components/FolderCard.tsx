import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Folder } from '../services/library';
import type { StringKey } from '../i18n/strings';
import { colors, fontSize, radius, spacing } from '../theme';

const COVER_SLOTS = 4;

/**
 * What a folder holds, in one line: the subfolders, when there are any, and
 * then the items in it and everything under it.
 *
 * Here rather than in each screen because the library grid and the folder
 * screen's list of subfolders have to read the same, and because the count
 * means nothing without the word that goes with it.
 */
export function folderCountLabel(
  folder: { itemCount: number; childCount: number },
  t: (key: StringKey, vars?: Record<string, string>) => string,
): string {
  const items = t('library.folderCount', { count: String(folder.itemCount) });
  if (folder.childCount === 0) return items;
  return t('library.folderCountNested', {
    folders: String(folder.childCount),
    items,
  });
}

/**
 * Folder card: its cover, name and count, with a badge when it is private
 * or pinned.
 *
 * A chosen cover fills the card on its own. The 2x2 collage is what stands
 * in when nobody has chosen one -- four thumbnails say more about an
 * unlabelled folder than the newest one does, but once a cover is picked
 * that choice is the answer and the other three only dilute it.
 */
export function FolderCard({
  folder,
  countLabel,
  lockedLabel,
  pinnedLabel,
  onPress,
}: {
  folder: Folder;
  countLabel: string;
  lockedLabel: string;
  pinnedLabel: string;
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
        {folder.hasCover && folder.coverUris[0] !== undefined ? (
          <Image
            source={{ uri: folder.coverUris[0] }}
            style={styles.single}
            resizeMode="cover"
          />
        ) : (
          slots.map((uri, index) => (
            <View
              // Four fixed slots: the position is the identity, so the index
              // is the right key here
              key={index}
              style={styles.slot}>
              {uri ? (
                <Image
                  source={{ uri }}
                  style={styles.slotImage}
                  resizeMode="cover"
                />
              ) : null}
            </View>
          ))
        )}

        {folder.locked ? (
          <View style={styles.lock} accessibilityLabel={lockedLabel} accessible>
            <View style={styles.lockBody} />
            <View style={styles.lockShackle} />
          </View>
        ) : null}

        {/*
          Left, so it never sits under the lock. A pinned folder is already
          at the top of the list; the badge is there to say that this is why,
          rather than leaving the order looking arbitrary.
        */}
        {folder.pinned ? (
          <View style={styles.pin} accessibilityLabel={pinnedLabel} accessible>
            <Text style={styles.pinMark}>{'\u2605'}</Text>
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
  // A chosen cover has the card to itself.
  single: {
    width: '100%',
    height: '100%',
  },
  slotImage: {
    width: '100%',
    height: '100%',
  },
  pin: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(14,16,20,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinMark: {
    color: colors.accent,
    fontSize: 15,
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
