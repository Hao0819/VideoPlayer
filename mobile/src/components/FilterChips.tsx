import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import type { MediaFilter } from '../services/library';
import { MIN_TOUCH, colors, fontSize, spacing } from '../theme';

export type FilterOption = { value: MediaFilter; label: string };

/** All / Videos / Photos. Scrolls horizontally so long labels are not clipped */
export function FilterChips({
  options,
  value,
  onChange,
}: {
  options: readonly FilterOption[];
  value: MediaFilter;
  onChange: (next: MediaFilter) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}>
      {options.map(option => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={({ pressed }) => [
              styles.chip,
              active ? styles.chipActive : styles.chipIdle,
              pressed && styles.pressed,
            ]}>
            <Text style={[styles.label, active && styles.labelActive]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: spacing.sm,
    paddingRight: spacing.lg,
  },
  chip: {
    height: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: spacing.xl - 4,
    borderRadius: MIN_TOUCH / 2,
  },
  chipActive: {
    backgroundColor: colors.accent,
  },
  chipIdle: {
    borderWidth: 1,
    borderColor: colors.border,
  },
  pressed: {
    opacity: 0.7,
  },
  label: {
    color: colors.textPrimary,
    fontSize: fontSize.chip,
    fontWeight: '500',
  },
  labelActive: {
    color: colors.onAccent,
    fontWeight: '600',
  },
});
