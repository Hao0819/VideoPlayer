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
  menuLabel,
  onPress,
  onLongPress,
  onMenu,
  selecting = false,
  selected = false,
}: {
  folder: Folder;
  countLabel: string;
  lockedLabel: string;
  pinnedLabel: string;
  /** Names the three-dot button for a screen reader. */
  menuLabel?: string;
  onPress: () => void;
  onLongPress?: () => void;
  /**
   * Opens the folder's own menu from here. Left out for a card that has no
   * menu -- Uncategorised, which is a view of what is filed nowhere rather
   * than a folder that can be renamed or deleted.
   */
  onMenu?: () => void;
  /** Several cards are being picked; the menu steps aside for the tick. */
  selecting?: boolean;
  selected?: boolean;
}) {
  const slots = Array.from(
    { length: COVER_SLOTS },
    (_, i) => folder.coverUris[i],
  );

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityState={selecting ? { selected } : undefined}
      style={({ pressed }) => [
        styles.card,
        pressed && styles.pressed,
        selected && styles.selectedCard,
      ]}>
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
        {folder.pinned && !selecting ? (
          <View style={styles.pin} accessibilityLabel={pinnedLabel} accessible>
            <Text style={styles.pinMark}>{'\u2605'}</Text>
          </View>
        ) : null}

        {/*
          While picking, every card says whether it is in: an empty ring is
          as much a part of the answer as a tick, and a card with nothing on
          it would read as one that cannot be picked.
        */}
        {selecting ? (
          <View style={[styles.tick, selected && styles.tickOn]}>
            {selected ? <Text style={styles.tickMark}>{'\u2713'}</Text> : null}
          </View>
        ) : null}
      </View>

      <View style={styles.body}>
        <View style={styles.text}>
          <Text style={styles.name} numberOfLines={1}>
            {folder.name}
          </Text>
          <Text style={styles.count}>{countLabel}</Text>
        </View>

        {/*
          Renaming, pinning, the cover and deleting are all reachable from
          here, so the folder no longer has to be opened and left again to
          do something to it.

          Its own Pressable inside the card's: a tap on the dots must not
          also open the folder, which is what the card around it does.
        */}
        {onMenu !== undefined && !selecting ? (
          <Pressable
            onPress={onMenu}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={menuLabel}
            style={({ pressed }) => [styles.menu, pressed && styles.pressed]}>
            <Text style={styles.menuMark}>{'\u22EF'}</Text>
          </Pressable>
        ) : null}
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
  selectedCard: {
    borderWidth: 2,
    borderColor: colors.accent,
  },
  tick: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: 'rgba(14,16,20,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickOn: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  tickMark: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  menu: {
    width: 32,
    height: 32,
    marginLeft: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuMark: {
    color: colors.textSecondary,
    fontSize: 20,
    lineHeight: 22,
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
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    paddingTop: 10,
  },
  // The name and count take what is left once the dots have their width,
  // so a long name is cut rather than pushing the button off the card.
  text: {
    flex: 1,
    minWidth: 0,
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
