import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useI18n } from '../i18n/I18nProvider';
import { LANGUAGES, LANGUAGE_LABELS } from '../i18n/strings';
import { MIN_TOUCH, colors, fontSize, radius, spacing } from '../theme';

/**
 * 语言切换。两个选项横排,选中项用强调色。
 * 选项名各用各自的语言写,不跟着当前语言翻译 —— 看不懂当前语言的人
 * 也能找到自己那一项。
 */
export function LanguageToggle() {
  const { lang, setLang, t } = useI18n();

  return (
    <View style={styles.card}>
      <Text style={styles.label}>{t('settings.language')}</Text>

      <View style={styles.row} accessibilityRole="radiogroup">
        {LANGUAGES.map(option => {
          const selected = option === lang;
          return (
            <Pressable
              key={option}
              onPress={() => setLang(option)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              style={({ pressed }) => [
                styles.option,
                selected && styles.optionSelected,
                pressed && styles.optionPressed,
              ]}>
              <Text
                style={[styles.optionText, selected && styles.optionTextSelected]}>
                {LANGUAGE_LABELS[option]}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.hint}>{t('settings.languageHint')}</Text>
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
    gap: spacing.md,
  },
  label: {
    color: colors.textSecondary,
    fontSize: fontSize.label,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  option: {
    flex: 1,
    minHeight: MIN_TOUCH,
    borderRadius: radius.button,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionSelected: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  optionPressed: {
    opacity: 0.7,
  },
  optionText: {
    color: colors.textPrimary,
    fontSize: fontSize.heading,
    fontWeight: '600',
  },
  optionTextSelected: {
    color: colors.onAccent,
  },
  hint: {
    color: colors.textSecondary,
    fontSize: fontSize.caption,
    lineHeight: 17,
  },
});
