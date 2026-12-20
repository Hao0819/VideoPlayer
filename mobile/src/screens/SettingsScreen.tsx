import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ScreenScaffold } from '../components/ScreenScaffold';
import { LanguageToggle } from '../components/LanguageToggle';
import { useI18n } from '../i18n/I18nProvider';
import type { RootStackParamList } from '../navigation/types';
import { MIN_TOUCH, colors, fontSize, radius, spacing } from '../theme';
import { reclaimSpace } from '../services/storage';
import { formatBytes } from '../format';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function SettingsScreen() {
  const navigation = useNavigation<Nav>();
  const { t, tl } = useI18n();
  /** What the last sweep found, or null before one has been run. */
  const [swept, setSwept] = useState<string | null>(null);
  const [sweeping, setSweeping] = useState(false);

  // The app sweeps at every start as well. This is here so the person can
  // see it happen and see the number, which is the thing they asked for when
  // the space did not appear to go down.
  const sweep = useCallback(() => {
    if (sweeping) return;
    setSweeping(true);
    setSwept(t('settings.storageWorking'));
    reclaimSpace()
      .then(({ bytes, files }) =>
        setSwept(
          files === 0
            ? t('settings.storageNothing')
            : t('settings.storageFreed', {
                size: formatBytes(bytes),
                count: String(files),
              }),
        ),
      )
      .catch(() => setSwept(t('settings.storageNothing')))
      .finally(() => setSweeping(false));
  }, [sweeping, t]);

  return (
    <ScreenScaffold
      title={t('settings.title')}
      description={t('settings.desc')}
      todo={tl('settings.todo')}>
      <LanguageToggle />

      <Pressable
        onPress={() => navigation.navigate('Recent')}
        accessibilityRole="button"
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <View style={styles.rowText}>
          <Text style={styles.rowLabel}>{t('settings.recent')}</Text>
          <Text style={styles.rowHint}>{t('settings.recentHint')}</Text>
        </View>
        <Text style={styles.chevron}>{'\u203a'}</Text>
      </Pressable>

      <Pressable
        onPress={sweep}
        accessibilityRole="button"
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <View style={styles.rowText}>
          <Text style={styles.rowLabel}>{t('settings.storage')}</Text>
          <Text style={styles.rowHint}>
            {swept ?? t('settings.storageHint')}
          </Text>
        </View>
      </Pressable>
    </ScreenScaffold>
  );
}

const styles = StyleSheet.create({
  row: {
    marginTop: spacing.lg,
    minHeight: MIN_TOUCH,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  pressed: {
    opacity: 0.6,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowLabel: {
    color: colors.textPrimary,
    fontSize: fontSize.body,
  },
  rowHint: {
    color: colors.textSecondary,
    fontSize: fontSize.label,
  },
  chevron: {
    color: colors.textSecondary,
    fontSize: 22,
  },
});
