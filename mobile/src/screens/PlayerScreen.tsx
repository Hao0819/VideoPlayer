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

/** The speeds the sheet offers. */
const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3] as const;

/**
 * How the picture fills the screen.
 *
 * contain fits the whole frame and leaves bars; cover fills the screen and
 * crops the overflow, which is what "zoom in" means on a phone player;
 * stretch fills it by distorting. react-native-video takes these directly.
 */
const FITS = ['contain', 'cover', 'stretch'] as const;
type Fit = (typeof FITS)[number];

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
  const [rate, setRate] = useState<number>(1);
  const [fit, setFit] = useState<Fit>('contain');
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [ended, setEnded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [trackWidth, setTrackWidth] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [fitOpen, setFitOpen] = useState(false);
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

  /**
   * A tap on the picture plays or pauses, and brings the controls back.
   *
   * It used to only show and hide the controls, which meant that once they
   * had timed out there was no way to pause at all: the one control that
   * could was the one that had just gone.
   */
  const onSurfacePress = useCallback(() => {
    togglePlay();
    setControlsVisible(true);
  }, [togglePlay]);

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

  const speedActions: SheetAction[] = RATES.map(value => ({
    label: `${value}×`,
    selected: value === rate,
    onPress: () => {
      setRate(value);
      setSpeedOpen(false);
      setControlsVisible(true);
    },
  }));

  const fitActions: SheetAction[] = FITS.map(value => ({
    label: t(`player.fit_${value}` as const),
    selected: value === fit,
    onPress: () => {
      setFit(value);
      setFitOpen(false);
      setControlsVisible(true);
    },
  }));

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

      <View style={styles.surface}>
        <Video
          ref={videoRef}
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          paused={paused}
          rate={rate}
          resizeMode={fit}
          onLoad={onLoad}
          onProgress={onProgress}
          onEnd={onEnd}
          onError={onError}
          progressUpdateInterval={250}
        />

        {/*
          Over the video, not around it. ExoPlayer's surface swallows touches
          on Android, so a Pressable wrapping the video never saw them and
          tapping the picture did nothing. The controls are rendered after
          this layer, so they take their own taps first.
        */}
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onSurfacePress}
          accessibilityRole="button"
          accessibilityLabel={paused ? t('player.play') : t('player.pause')}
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
      </View>

      <View style={styles.options}>
        <Pressable
          onPress={() => setSpeedOpen(true)}
          style={styles.option}
          accessibilityRole="button"
          accessibilityLabel={t('player.speed')}>
          <Text style={styles.optionLabel}>{t('player.speed')}</Text>
          <Text style={styles.optionValue}>{rate}×</Text>
        </Pressable>

        <Pressable
          onPress={() => setFitOpen(true)}
          style={styles.option}
          accessibilityRole="button"
          accessibilityLabel={t('player.fit')}>
          <Text style={styles.optionLabel}>{t('player.fit')}</Text>
          <Text style={styles.optionValue}>
            {t(`player.fit_${fit}` as const)}
          </Text>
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

      <ActionSheet
        visible={speedOpen}
        onClose={() => setSpeedOpen(false)}
        title={t('player.speed')}
        actions={speedActions}
      />

      <ActionSheet
        visible={fitOpen}
        onClose={() => setFitOpen(false)}
        title={t('player.fit')}
        body={t('player.fitHint')}
        actions={fitActions}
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
