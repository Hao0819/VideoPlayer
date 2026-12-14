import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../i18n/I18nProvider';
import { MIN_TOUCH, colors, fontSize, radius, spacing } from '../theme';

export type ScaffoldAction = {
  label: string;
  onPress: () => void;
  tone?: 'accent' | 'normal' | 'danger';
};

type Props = {
  /** The screen number and name from the design, e.g. "3 Folder contents" */
  title: string;
  /** What this screen is for */
  description: string;
  /** The route params, shown on screen while scaffolding so they can be checked */
  params?: object;
  /** Where this screen can navigate to */
  actions?: ScaffoldAction[];
  /** What is still to be built here */
  todo?: readonly string[];
  /** Real content, placed between the description and the to-do list */
  children?: React.ReactNode;
  /**
   * Whether this screen absorbs the bottom safe-area inset itself.
   * Screens inside the tab bar leave it to the tab bar; pushed screens do it.
   */
  bottomInset?: boolean;
};

/**
 * A placeholder screen for the scaffolding stage, replaced one by one as the
 * real screens get built.
 */
export function ScreenScaffold({
  title,
  description,
  params,
  actions,
  todo,
  children,
  bottomInset = false,
}: Props) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();

  const contentStyle: ViewStyle = {
    padding: spacing.lg,
    paddingBottom: spacing.xl + (bottomInset ? insets.bottom : 0),
    gap: spacing.lg,
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={contentStyle}
      contentInsetAdjustmentBehavior="automatic">
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{description}</Text>
      </View>

      {children}

      {params !== undefined && Object.keys(params).length > 0 ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>{t('common.routeParams')}</Text>
          <Text style={styles.code}>{JSON.stringify(params, null, 2)}</Text>
        </View>
      ) : null}

      {todo && todo.length > 0 ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>{t('common.todo')}</Text>
          {todo.map(item => (
            <View key={item} style={styles.todoRow}>
              <View style={styles.bullet} />
              <Text style={styles.todoText}>{item}</Text>
            </View>
          ))}
        </View>
      ) : null}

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
                action.tone === 'danger' && styles.buttonDanger,
                pressed && styles.buttonPressed,
              ]}>
              <Text
                style={[
                  styles.buttonText,
                  action.tone === 'accent' && styles.buttonTextAccent,
                  action.tone === 'danger' && styles.buttonTextDanger,
                ]}>
                {action.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    gap: spacing.xs,
  },
  title: {
    color: colors.textPrimary,
    fontSize: fontSize.title,
    fontWeight: '700',
  },
  description: {
    color: colors.textSecondary,
    fontSize: fontSize.body,
    lineHeight: 22,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardLabel: {
    color: colors.textSecondary,
    fontSize: fontSize.label,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  code: {
    color: colors.textPrimary,
    fontSize: fontSize.label,
    fontFamily: 'monospace',
    lineHeight: 19,
  },
  todoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  bullet: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: colors.accent,
    marginTop: 7,
  },
  todoText: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: fontSize.body,
    lineHeight: 21,
  },
  actions: {
    gap: spacing.md,
  },
  button: {
    minHeight: MIN_TOUCH,
    borderRadius: radius.button,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  buttonAccent: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  buttonDanger: {
    borderColor: colors.danger,
  },
  buttonPressed: {
    opacity: 0.7,
  },
  buttonText: {
    color: colors.textPrimary,
    fontSize: fontSize.heading,
    fontWeight: '600',
  },
  buttonTextAccent: {
    color: colors.onAccent,
  },
  buttonTextDanger: {
    color: colors.danger,
  },
});
