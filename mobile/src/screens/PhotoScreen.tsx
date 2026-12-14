import React from 'react';
import { Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../i18n/I18nProvider';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { MIN_TOUCH, colors, fontSize, radius, spacing } from '../theme';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Photo'>;

/**
 * 8 Photo viewer. Immersive full screen with a thumbnail strip at the
 * bottom; the controls absorb the safe-area insets themselves.
 */
export function PhotoScreen({ route, navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { assetId } = route.params;

  return (
    <View style={styles.root}>
      <StatusBar hidden />

      <View style={styles.surface}>
        <Text style={styles.surfaceText}>{t('photo.surface')}</Text>
        <Text style={styles.surfaceHint}>{t('photo.surfaceHint')}</Text>
      </View>

      <View style={[styles.topBar, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          style={styles.iconButton}>
          <Text style={styles.iconGlyph}>‹</Text>
        </Pressable>

        <Text numberOfLines={1} style={styles.title}>
          {assetId}
        </Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.moreActions')}
          style={styles.iconButton}>
          <Text style={styles.iconGlyph}>⋯</Text>
        </Pressable>
      </View>

      <View
        style={[
          styles.bottomBar,
          { paddingBottom: insets.bottom + spacing.md },
        ]}>
        <Text style={styles.meta}>{t('photo.meta')}</Text>

        <View style={styles.strip}>
          {[0, 1, 2, 3, 4, 5].map(i => (
            <View
              key={i}
              style={[styles.thumb, i === 2 && styles.thumbActive]}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
  },
  surface: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  surfaceText: {
    color: colors.textSecondary,
    fontSize: fontSize.heading,
    fontWeight: '600',
  },
  surfaceHint: {
    color: colors.textSecondary,
    fontSize: fontSize.label,
    textAlign: 'center',
    lineHeight: 19,
    opacity: 0.8,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.sm,
    backgroundColor: 'rgba(14,16,20,0.72)',
  },
  iconButton: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconGlyph: {
    color: colors.textPrimary,
    fontSize: 28,
    lineHeight: 32,
  },
  title: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: fontSize.heading,
    fontWeight: '600',
  },
  bottomBar: {
    marginTop: 'auto',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.md,
    backgroundColor: 'rgba(14,16,20,0.72)',
  },
  meta: {
    color: colors.textSecondary,
    fontSize: fontSize.caption,
  },
  strip: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  thumb: {
    width: 48,
    height: 48,
    borderRadius: radius.button - 6,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  thumbActive: {
    borderWidth: 2,
    borderColor: colors.accent,
  },
});
