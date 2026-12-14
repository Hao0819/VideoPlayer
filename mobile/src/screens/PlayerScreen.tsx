import React from 'react';
import {
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../i18n/I18nProvider';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { MIN_TOUCH, colors, fontSize, radius, spacing } from '../theme';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Player'>;

/**
 * 7 Video playback. Immersive full screen: the picture fills it and the
 * controls absorb the safe-area insets themselves.
 * A shell for now; the two engines (react-native-video, falling back to VLC)
 * arrive in the second half of stage 1.
 */
export function PlayerScreen({ route, navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { title } = route.params;

  return (
    <View style={styles.root}>
      <StatusBar hidden />

      {/* Stand-in for the video surface, filling the screen */}
      <View style={styles.surface}>
        <Text style={styles.surfaceText}>{t('player.surface')}</Text>
        <Text style={styles.surfaceHint}>{t('player.surfaceHint')}</Text>
      </View>

      {/* Top bar: back, title, overflow */}
      <View style={[styles.topBar, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
          style={styles.iconButton}>
          <Text style={styles.iconGlyph}>‹</Text>
        </Pressable>

        <Text numberOfLines={1} style={styles.title}>
          {title ?? t('player.untitled')}
        </Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.moreActions')}
          style={styles.iconButton}>
          <Text style={styles.iconGlyph}>⋯</Text>
        </Pressable>
      </View>

      {/* Bottom controls, clearing the gesture bar */}
      <View
        style={[styles.bottomBar, { paddingBottom: insets.bottom + spacing.md }]}>
        <View style={styles.badgeRow}>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{t('player.decoder')}</Text>
          </View>
        </View>

        <View style={styles.progressTrack}>
          <View style={styles.progressFill} />
          <View style={styles.progressKnob} />
        </View>

        <View style={styles.timeRow}>
          <Text style={styles.time}>00:00</Text>
          <Text style={styles.time}>--:--</Text>
        </View>

        <View style={styles.controlRow}>
          {(['player.speed', 'player.subtitles', 'player.audio', 'player.lock'] as const).map(key => (
            <Pressable
              key={key}
              accessibilityRole="button"
              style={styles.controlButton}>
              <Text style={styles.controlText}>{t(key)}</Text>
            </Pressable>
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
    gap: spacing.sm,
    backgroundColor: 'rgba(14,16,20,0.72)',
  },
  badgeRow: {
    flexDirection: 'row',
  },
  badge: {
    backgroundColor: colors.card,
    borderRadius: radius.button,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
  },
  badgeText: {
    color: colors.textSecondary,
    fontSize: fontSize.caption,
  },
  progressTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.border,
    justifyContent: 'center',
  },
  progressFill: {
    width: '0%',
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.accent,
  },
  progressKnob: {
    position: 'absolute',
    left: -5,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: colors.accent,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  time: {
    color: colors.textSecondary,
    fontSize: fontSize.caption,
    fontVariant: ['tabular-nums'],
  },
  controlRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  controlButton: {
    minHeight: MIN_TOUCH,
    minWidth: MIN_TOUCH + 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlText: {
    color: colors.textPrimary,
    fontSize: fontSize.body,
  },
});
