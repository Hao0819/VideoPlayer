import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MIN_TOUCH, colors, fontSize, radius, spacing } from '../theme';

export type NoticeAction = {
  label: string;
  onPress: () => void;
  tone?: 'accent' | 'normal';
};

/**
 * A notice card: title, body and some buttons.
 * Shared by the permission-denied, partial-access and read-failure states.
 */
export function NoticeCard({
  title,
  body,
  tone = 'normal',
  actions,
}: {
  title: string;
  body: string;
  tone?: 'normal' | 'warning';
  actions?: NoticeAction[];
}) {
  return (
    <View style={[styles.card, tone === 'warning' && styles.cardWarning]}>
      <Text style={[styles.title, tone === 'warning' && styles.titleWarning]}>
        {title}
      </Text>
      <Text style={styles.body}>{body}</Text>

      {actions && actions.length > 0 ? (
        <View style={styles.actions}>
          {actions.map(action => (
            <Pressable
              key={action.label}
              onPress={action.onPress}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.button,
                action.tone === 'accent' && styles.buttonAccent,
                pressed && styles.buttonPressed,
              ]}>
              <Text
                style={[
                  styles.buttonText,
                  action.tone === 'accent' && styles.buttonTextAccent,
                ]}>
                {action.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardWarning: {
    borderColor: colors.accent,
  },
  title: {
    color: colors.textPrimary,
    fontSize: fontSize.heading,
    fontWeight: '700',
  },
  titleWarning: {
    color: colors.accent,
  },
  body: {
    color: colors.textSecondary,
    fontSize: fontSize.body,
    lineHeight: 21,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  button: {
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    borderRadius: radius.button,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  buttonAccent: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  buttonPressed: {
    opacity: 0.7,
  },
  buttonText: {
    color: colors.textPrimary,
    fontSize: fontSize.body,
    fontWeight: '600',
  },
  buttonTextAccent: {
    color: colors.onAccent,
  },
});
