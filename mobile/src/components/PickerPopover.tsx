import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
} from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme';

export type PopoverOption = {
  label: string;
  selected: boolean;
  onPress: () => void;
};

/** Where the popover should point, in window coordinates. */
export type Anchor = { x: number; y: number; width: number };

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

  if (anchor === null) return null;

  // Sit on top of the anchor, and keep clear of the right edge when the
  // anchor is near it.
  const left = Math.min(anchor.x, width - PANEL_WIDTH - spacing.md);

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
            { left: Math.max(spacing.md, left), bottom: height - anchor.y + 8 },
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

const PANEL_WIDTH = 112;

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  panel: {
    position: 'absolute',
    width: PANEL_WIDTH,
    // Tall enough for a short list to show whole, short enough that a longer
    // one scrolls rather than running off the top of the screen.
    maxHeight: 320,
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
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowSelected: {
    backgroundColor: colors.surfaceRaised,
  },
  label: {
    color: colors.textSecondary,
    fontSize: fontSize.body,
  },
  labelSelected: {
    color: colors.textPrimary,
    fontWeight: '700',
  },
});
