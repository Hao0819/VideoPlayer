import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fontSize, radius, spacing } from '../theme';

export type PopoverOption = {
  label: string;
  selected: boolean;
  onPress: () => void;
};

/** The button the popover belongs to, in window coordinates. */
export type Anchor = { x: number; y: number; width: number; height: number };

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Null until the button that opens this has been measured. */
  anchor: Anchor | null;
  options: readonly PopoverOption[];
  accessibilityLabel: string;
};

/**
 * A short list of values that opens against the button it belongs to.
 *
 * A bottom sheet is the wrong shape for picking a playback speed: it is the
 * width of the screen and a reach away from the control that opened it, for
 * a column of numbers. This sits on top of that control instead.
 *
 * Still a Modal, so a tap anywhere else closes it without every screen
 * underneath having to know it is open.
 */
export function PickerPopover({
  visible,
  onClose,
  anchor,
  options,
  accessibilityLabel,
}: Props) {
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  if (anchor === null) return null;

  // Keep clear of the right edge when the anchor is near it.
  const left = Math.min(anchor.x, width - PANEL_WIDTH - spacing.md);

  /*
   * Open on whichever side of the button has the room, and never ask for
   * more height than that side has.
   *
   * It used to always open upwards, which is right in full screen, where the
   * controls are at the foot of the display. Upright the video sits at the
   * top of the screen and there is barely any room above its controls, so
   * the top of the list was cut off by the top of the screen -- and the list
   * scrolled, so nothing showed that the first value was up there at all.
   */
  const spaceAbove = anchor.y - insets.top - GAP;
  const spaceBelow =
    height - (anchor.y + anchor.height) - insets.bottom - GAP;
  const below = spaceBelow > spaceAbove;
  const maxHeight = Math.max(
    MIN_PANEL_HEIGHT,
    Math.min(MAX_PANEL_HEIGHT, below ? spaceBelow : spaceAbove),
  );
  const placement = below
    ? { top: anchor.y + anchor.height + GAP }
    : { bottom: height - anchor.y + GAP };

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={onClose}>
      <Pressable
        style={styles.scrim}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}>
        {/* Taps inside the panel stop here instead of closing it. */}
        <Pressable
          onPress={() => {}}
          style={[
            styles.panel,
            { left: Math.max(spacing.md, left), maxHeight },
            placement,
          ]}>
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.list}>
            {options.map(option => (
              <Pressable
                key={option.label}
                onPress={option.onPress}
                style={[styles.row, option.selected && styles.rowSelected]}
                accessibilityRole="radio"
                accessibilityState={{ selected: option.selected }}>
                <Text
                  style={[
                    styles.label,
                    option.selected && styles.labelSelected,
                  ]}>
                  {option.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// The widest label is 1.75x: five characters at 13sp, about 38dp.
const PANEL_WIDTH = 72;
const GAP = 8;
/** Enough for three rows, so it is still a list if the room is tight. */
const MIN_PANEL_HEIGHT = 112;
const MAX_PANEL_HEIGHT = 320;

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  panel: {
    position: 'absolute',
    width: PANEL_WIDTH,
    paddingVertical: spacing.xs,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  list: {
    paddingHorizontal: spacing.xs,
  },
  row: {
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowSelected: {
    backgroundColor: colors.surfaceRaised,
  },
  label: {
    color: colors.textSecondary,
    fontSize: fontSize.label,
  },
  labelSelected: {
    color: colors.textPrimary,
    fontWeight: '700',
  },
});
