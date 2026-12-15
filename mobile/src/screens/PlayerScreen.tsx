import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Video, {
  type OnLoadData,
  type OnProgressData,
  type VideoRef,
} from 'react-native-video';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ActionSheet, type SheetAction } from '../components/ActionSheet';
import { useI18n } from '../i18n/I18nProvider';
import { setFolderCover } from '../db';
import { UNCATEGORISED_ID } from '../services/library';
import { MIN_TOUCH, colors, fontSize, spacing } from '../theme';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Player'>;

/** The speeds the rate button cycles through. */
const RATES = [1, 1.25, 1.5, 2, 0.5] as const;

/** How long the controls stay up after a tap, while playing. */
const CONTROLS_TIMEOUT_MS = 3000;

/** Seconds as m:ss, or h:mm:ss once it runs past an hour. */
function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const s = total % 60;
  const m = Math.floor(total / 60) % 60;
  const h = Math.floor(total / 3600);
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/**
 * 7 Video playback, on react-native-video (media3/ExoPlayer).
 *
 * Playback state lives here rather than in the Video component: the picture
 * is driven by `paused` and `rate` props, and position comes back through
 * onProgress. Seeking is the one thing that goes the other way, through the
 * ref, because there is no `position` prop to set.
 *
 * Deliberately not handled yet: subtitle and audio-track selection, and the
 * VLC fallback for what media3 cannot decode. onError below is where that
 * fallback will hook in, which is why it reports the failure instead of
 * swallowing it.
 */
export function PlayerScreen({ route, navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { uri, assetId, folderId, title } = route.params;

  const videoRef = useRef<VideoRef>(null);

  const [paused, setPaused] = useState(false);
  const [rateIndex, setRateIndex] = useState(0);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [ended, setEnded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [trackWidth, setTrackWidth] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  // The menu only offers what this video can actually do. A cover belongs to
  // a real folder row, and Uncategorised is the absence of one; moving and
  // setting a cover both need the database row, which something played from
  // outside the library does not have.
  const menuActions: SheetAction[] = [];
  if (assetId && folderId && folderId !== UNCATEGORISED_ID) {
    menuActions.push({
      label: t('player.setCover'),
      onPress: () => {
        setMenuOpen(false);
        setFolderCover(folderId, assetId)
          .then(() => setNote(t('player.coverSet')))
          .catch(() => setNote(t('player.coverFailed')));
      },
    });
  }
  if (assetId && folderId) {
    menuActions.push({
      label: t('player.moveTo'),
      onPress: () => {
        setMenuOpen(false);
        navigation.navigate('MoveTo', {
          assetIds: [assetId],
          fromFolderId: folderId,
        });
      },
    });
  }

  const rate = RATES[rateIndex] ?? 1;

  // Hide the controls again while playback runs. Paused, ended or failed they
  // stay up: there is nothing to watch underneath them.
  useEffect(() => {
    if (!controlsVisible || paused || ended || failed) return;
    const timer = setTimeout(
      () => setControlsVisible(false),
      CONTROLS_TIMEOUT_MS,
    );
    return () => clearTimeout(timer);
  }, [controlsVisible, paused, ended, failed]);

  const onLoad = useCallback((data: OnLoadData) => {
    setDuration(data.duration);
  }, []);

  const onProgress = useCallback((data: OnProgressData) => {
    setPosition(data.currentTime);
  }, []);

  const onEnd = useCallback(() => {
    setEnded(true);
    setPaused(true);
    setControlsVisible(true);
  }, []);

  const onError = useCallback(() => {
    // Expected on this device for anything media3 has no decoder for, AV1
    // above all. Show it rather than leaving a black rectangle.
    setFailed(true);
    setControlsVisible(true);
  }, []);

  const togglePlay = useCallback(() => {
    if (failed) return;
    if (ended) {
      // seek(0) on its own leaves the player at the end and it re-fires onEnd,
      // so the ended flag has to be cleared here too.
      videoRef.current?.seek(0);
      setPosition(0);
      setEnded(false);
      setPaused(false);
      return;
    }
    setPaused(prev => !prev);
    setControlsVisible(true);
  }, [ended, failed]);

  const onSurfacePress = useCallback(() => {
    setControlsVisible(prev => !prev);
  }, []);

  const onTrackLayout = useCallback((e: LayoutChangeEvent) => {
    setTrackWidth(e.nativeEvent.layout.width);
  }, []);

  const onTrackPress = useCallback(
    (e: { nativeEvent: { locationX: number } }) => {
      if (duration <= 0 || trackWidth <= 0) return;
      const ratio = Math.min(
        1,
        Math.max(0, e.nativeEvent.locationX / trackWidth),
      );
      const target = ratio * duration;
      videoRef.current?.seek(target);
      // Move the thumb now instead of waiting for the next onProgress, or the
      // bar visibly springs back before it catches up.
      setPosition(target);
      setEnded(false);
      setControlsVisible(true);
    },
    [duration, trackWidth],
  );

  const cycleRate = useCallback(() => {
    setRateIndex(prev => (prev + 1) % RATES.length);
    setControlsVisible(true);
  }, []);

  const progress = duration > 0 ? Math.min(1, position / duration) : 0;

  return (
    <View style={styles.root}>
      <StatusBar hidden />

      <View style={[styles.topBar, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable
          onPress={navigation.goBack}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}>
          <Text style={styles.icon}>‹</Text>
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>
          {title ?? t('player.untitled')}
        </Text>
        {menuActions.length > 0 ? (
          <Pressable
            onPress={() => setMenuOpen(true)}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel={t('common.moreActions')}>
            <Text style={styles.icon}>⋯</Text>
          </Pressable>
        ) : (
          <View style={styles.iconButton} />
        )}
      </View>

      <Pressable onPress={onSurfacePress} style={styles.surface}>
        <Video
          ref={videoRef}
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          paused={paused}
          rate={rate}
          resizeMode="contain"
          onLoad={onLoad}
          onProgress={onProgress}
          onEnd={onEnd}
          onError={onError}
          progressUpdateInterval={250}
        />

        {failed ? (
          <View style={styles.failure}>
            <Text style={styles.failureTitle}>{t('player.errorTitle')}</Text>
            <Text style={styles.failureBody}>{t('player.errorBody')}</Text>
          </View>
        ) : null}

        {controlsVisible && !failed ? (
          <>
            <Pressable
              onPress={togglePlay}
              style={styles.playButton}
              accessibilityRole="button"
              accessibilityLabel={
                ended
                  ? t('player.replay')
                  : paused
                    ? t('player.play')
                    : t('player.pause')
              }>
              <Text style={styles.playGlyph}>
                {ended ? '↻' : paused ? '▶' : '❚❚'}
              </Text>
            </Pressable>

            <View style={styles.progressWrap}>
              <Pressable
                onPress={onTrackPress}
                onLayout={onTrackLayout}
                hitSlop={{ top: 12, bottom: 12 }}
                accessibilityRole="adjustable"
                accessibilityLabel={t('player.seek')}>
                <View style={styles.track}>
                  <View
                    style={[styles.trackFill, { width: `${progress * 100}%` }]}
                  />
                  <View
                    style={[styles.thumb, { left: `${progress * 100}%` }]}
                  />
                </View>
              </Pressable>
              <View style={styles.times}>
                <Text style={styles.time}>{formatTime(position)}</Text>
                <Text style={styles.time}>{formatTime(duration)}</Text>
              </View>
            </View>
          </>
        ) : null}
      </Pressable>

      <View style={styles.options}>
        <Pressable
          onPress={cycleRate}
          style={styles.option}
          accessibilityRole="button"
          accessibilityLabel={t('player.speed')}>
          <Text style={styles.optionLabel}>{t('player.speed')}</Text>
          <Text style={styles.optionValue}>{rate.toFixed(2)}×</Text>
        </Pressable>
      </View>

      <View style={styles.infoCard}>
        <Text style={styles.infoStrong}>{note ?? t('player.engine')}</Text>
        <Text style={styles.infoBody}>{t('player.engineBody')}</Text>
      </View>

      <ActionSheet
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        actions={menuActions}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  iconButton: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    color: colors.textPrimary,
    fontSize: 30,
    lineHeight: 34,
  },
  title: {
    flex: 1,
    minWidth: 0,
    color: colors.textPrimary,
    fontSize: fontSize.heading,
    fontWeight: '600',
  },
  surface: {
    width: '100%',
    aspectRatio: 16 / 9,
    marginTop: spacing.xs,
    backgroundColor: colors.videoSurface,
  },
  playButton: {
    position: 'absolute',
    alignSelf: 'center',
    top: '50%',
    marginTop: -32,
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.scrim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playGlyph: {
    color: '#FFFFFF',
    fontSize: 22,
  },
  progressWrap: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    bottom: 10,
  },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.track,
  },
  trackFill: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.accent,
  },
  thumb: {
    position: 'absolute',
    top: -5,
    width: 14,
    height: 14,
    marginLeft: -7,
    borderRadius: 7,
    backgroundColor: colors.accent,
  },
  times: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  time: {
    color: '#FFFFFF',
    fontSize: fontSize.meta,
  },
  failure: {
    // RN 0.89's generated types no longer expose absoluteFillObject, only the
    // registered absoluteFill, which cannot be spread into a style object.
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.xl,
  },
  failureTitle: {
    color: colors.danger,
    fontSize: fontSize.body,
    fontWeight: '600',
  },
  failureBody: {
    color: colors.textSecondary,
    fontSize: fontSize.label,
    textAlign: 'center',
  },
  options: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingTop: spacing.lg,
    paddingHorizontal: 20,
  },
  option: {
    minHeight: 56,
    minWidth: 84,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  optionLabel: {
    color: colors.textSecondary,
    fontSize: fontSize.meta,
  },
  optionValue: {
    color: colors.textPrimary,
    fontSize: fontSize.chip,
    fontWeight: '600',
  },
  infoCard: {
    marginTop: spacing.md,
    marginHorizontal: 20,
    paddingVertical: spacing.md,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.card,
  },
  infoStrong: {
    color: colors.textPrimary,
    fontSize: fontSize.label,
    fontWeight: '600',
  },
  infoBody: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: fontSize.label,
    lineHeight: 20,
  },
});
