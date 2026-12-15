import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../i18n/I18nProvider';
import { colors, fontSize, radius, spacing } from '../theme';

export type SheetAction = {
  label: string;
  onPress: () => void;
  /** Destructive actions are drawn in the danger colour. */
  tone?: 'danger';
  /** Ticked, for a sheet that is picking a value rather than doing a thing. */
  selected?: boolean;
};

/**
 * The bottom sheet behind every "..." menu, and behind the questions asked
 * before something irreversible.
 *
 * One component for both, because a confirmation is a menu with a title and
 * one action. Tapping outside cancels, which is why no action may be
 * destructive without a title saying what it will do.
 */
export function ActionSheet({
  visible,
  onClose,
  title,
  body,
  actions,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  body?: string;
  actions: readonly SheetAction[];
}) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();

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
        accessibilityLabel={t('common.cancel')}
      />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.xl }]}>
        {title ? <Text style={styles.title}>{title}</Text> : null}
        {body ? <Text style={styles.body}>{body}</Text> : null}

        {actions.map(action => (
          <Pressable
            key={action.label}
            onPress={action.onPress}
            style={styles.row}
            accessibilityRole={
              action.selected === undefined ? 'button' : 'radio'
            }
            accessibilityState={
              action.selected === undefined
                ? undefined
                : { selected: action.selected }
            }>
            <Text
              style={[
                styles.label,
                action.tone === 'danger' && styles.danger,
                action.selected === true && styles.selected,
              ]}>
              {action.label}
            </Text>
            {action.selected === true ? (
              <Text style={styles.tick}>✓</Text>
            ) : null}
          </Pressable>
        ))}

        <Pressable
          onPress={onClose}
          style={styles.row}
          accessibilityRole="button">
          <Text style={styles.cancel}>{t('common.cancel')}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
  },
  sheet: {
    paddingTop: spacing.lg,
    paddingHorizontal: 20,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    backgroundColor: colors.card,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '600',
  },
  body: {
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
    color: colors.textSecondary,
    fontSize: fontSize.label,
    lineHeight: 20,
  },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  label: {
    color: colors.textPrimary,
    fontSize: fontSize.body,
    fontWeight: '500',
  },
  danger: {
    color: colors.danger,
  },
  selected: {
    color: colors.accent,
  },
  tick: {
    color: colors.accent,
    fontSize: fontSize.body,
    fontWeight: '700',
  },
  cancel: {
    color: colors.textSecondary,
    fontSize: fontSize.body,
  },
});
