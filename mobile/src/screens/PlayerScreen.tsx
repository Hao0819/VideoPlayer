import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { isTransportStream } from '../services/convertToMp4';
import {
  BackHandler,
  FlatList,
  Image,
  PanResponder,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Video, {
  ViewType,
  type OnLoadData,
  type OnProgressData,
  type VideoRef,
} from 'react-native-video';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ActionSheet, type SheetAction } from '../components/ActionSheet';
import {
  PickerPopover,
  type Anchor,
  type PopoverOption,
} from '../components/PickerPopover';
import { ZoomableSurface } from '../components/ZoomableSurface';
import { useI18n } from '../i18n/I18nProvider';
import { setFolderCover } from '../db';
import { UNCATEGORISED_ID, loadFolderContents } from '../services/library';
import { applyOrder, isReversed } from '../services/folderOrder';
import { isAutoplayOn, setAutoplayOn } from '../services/playbackPrefs';
import {
  lockLandscape,
  lockPortrait,
  unlockOrientation,
} from '../services/screenOrientation';
import { MIN_TOUCH, colors, fontSize, radius, spacing } from '../theme';
import { formatBytes } from '../format';
import { fileSize } from '../services/assetActions';
import type { MediaItem } from '../services/mediaLibrary';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Player'>;

/** The speeds the picker offers. */
/**
 * After a seek, how long a progress report far from the target is distrusted,
 * and how far counts as far. Reports already in flight from before the seek
 * show the old position; a quarter-second poll and a seek that takes 70 to
 * 150 ms both fit well inside this.
 */
const SEEK_SETTLE_MS = 800;
/** Least gap between the picture following the thumb during a drag. */
const LIVE_SEEK_MS = 120;
const SEEK_NEAR_S = 2;

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;

/** How long the controls stay up after a tap, while playing. */
const CONTROLS_TIMEOUT_MS = 3000;

/** Keep a ratio inside the bar. */
const clamp = (value: number) => Math.min(1, Math.max(0, value));

/**
 * How close two taps must be to count as one double tap.
 *
 * It is also how long a tap that would hide the controls waits before it
 * does, since until the window is up that tap may yet turn out to be the
 * first half of a double one.
 */
const DOUBLE_TAP_MS = 280;

/**
 * What a double tap on the video does, by where it landed.
 *
 * The outer two fifths of the width jump; the fifth in the middle keeps the
 * pause this used to do everywhere. Back is the shorter jump because it is
 * what gets used after missing a line of speech, where ten seconds is too far.
 */
const BACK_SECONDS = 5;
const FORWARD_SECONDS = 10;
/** How much of the width, at each edge, jumps rather than pauses. */
const JUMP_EDGE = 0.4;
/** How long the arrows stay up after a jump. */
const JUMP_SHOWN_MS = 700;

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
 * The route carries what to play. Everything that can change while the screen
 * is up -- including which item that is, since the list underneath can switch
 * to another one -- is state here rather than route params.
 */
export function PlayerScreen({ route, navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  const { folderId } = route.params;

  const videoRef = useRef<VideoRef>(null);

  /**
   * The size of the picture area, for the zoom to clamp against.
   *
   * Measured rather than assumed: it is a 16:9 slice of the width inline and
   * the whole window in full screen, and the two give very different room to
   * push a magnified frame around in.
   */
  const [surface, setSurface] = useState({ width: 0, height: 0 });

  const onSurfaceLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { width: w, height: h } = event.nativeEvent.layout;
      setSurface(prev => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    },
    [],
  );
  const speedButtonRef = useRef<React.ComponentRef<typeof View>>(null);

  const [current, setCurrent] = useState<{
    uri: string;
    assetId?: string;
    title?: string;
  }>({
    uri: route.params.uri,
    assetId: route.params.assetId,
    title: route.params.title,
  });

  const [paused, setPaused] = useState(false);

  /**
   * Bumped for every item started here, and part of the player's key.
   *
   * A changed source on its own is not enough: the player kept across the
   * change is the same one, still holding the state it was left in. Ending
   * one video and picking another put a fresh video on screen under a replay
   * button, because the old player announced the end it was already at.
   *
   * It counts rather than just following the uri so that starting the same
   * item again is also a fresh player.
   */
  const [playToken, setPlayToken] = useState(0);

  /** Whether finishing a video starts the next one. Remembered. */
  const [autoplay, setAutoplay] = useState(true);

  // onEnd is defined before the things it needs at the end of a video, so it
  // reads them from refs that later lines fill in. Ordering the file the
  // other way round would put the player's own callbacks below the list of
  // what is in the folder, which is harder to follow than this is.
  const autoplayRef = useRef(true);
  const nextVideoRef = useRef<MediaItem | null>(null);
  const openItemRef = useRef<((item: MediaItem) => void) | null>(null);
  const [rate, setRate] = useState<number>(1);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [ended, setEnded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [trackWidth, setTrackWidth] = useState(0);

  /**
   * Where the finger is on the bar, 0 to 1, while it is down. Null the rest
   * of the time, when the bar follows playback instead.
   */
  const [scrubbing, setScrubbing] = useState<number | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [portraitVideo, setPortraitVideo] = useState(false);
  const [siblings, setSiblings] = useState<readonly MediaItem[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [speedAnchor, setSpeedAnchor] = useState<Anchor | null>(null);
  const [note, setNote] = useState<string | null>(null);
  /** Whether this file is a transport stream, which is what can be converted. */
  const [isTs, setIsTs] = useState(false);
  /** The jump a double tap just made, shown over the video for a moment. */
  const [jumped, setJumped] = useState<number | null>(null);
  /** Where the file is, once the menu has been asked. Null while it is not. */
  const [fileInfo, setFileInfo] = useState<string | null>(null);

  // PanResponder is built once and keeps the closure it was built with, so
  // everything the gesture reads lives in a ref that follows the state.
  const scrubbingRef = useRef<number | null>(null);
  const durationRef = useRef(0);
  const trackWidthRef = useRef(0);
  /** Where on the bar the finger went down, which the drag is measured from. */
  const grabbedAtRef = useRef<number | null>(null);
  /** The last seek: where it was aimed and when, to spot progress reports from before it. */
  const lastSeekRef = useRef<{ target: number; at: number } | null>(null);
  /** Whether playback was running when the drag began, so it can carry on after. */
  const resumeAfterDragRef = useRef(false);
  const pausedRef = useRef(false);
  /** When the picture last followed the thumb during a drag. */
  const lastLiveSeekRef = useRef(0);
  /** Where playback is, for the jump, which runs from a memoised callback. */
  const positionRef = useRef(0);
  const jumpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  scrubbingRef.current = scrubbing;
  durationRef.current = duration;
  positionRef.current = position;
  pausedRef.current = paused;
  trackWidthRef.current = trackWidth;

  const { uri, assetId, title } = current;

  // The menu only offers what this video can actually do. A cover belongs to
  // a real folder row, and Uncategorised is the absence of one; moving and
  // setting a cover both need the database row, which something played from
  // outside the library does not have.
  /**
   * Put the file's name, size and path on screen.
   *
   * The size is read from the file rather than the database row, so it is
   * right for something played from outside the library too, and so a row
   * whose size was never recorded still shows one. A read that fails leaves
   * the size unknown rather than the whole card unshown: the path is what
   * was asked for.
   */
  const showFileInfo = useCallback(() => {
    const path = uri.startsWith('file://') ? uri.slice('file://'.length) : uri;
    const name = title ?? path.split('/').pop() ?? '';
    const say = (size: string) =>
      setFileInfo(t('player.fileInfoBody', { name, size, path }));
    fileSize(path).then(size =>
      say(size === null ? t('player.fileInfoUnknown') : formatBytes(size)),
    );
  }, [t, title, uri]);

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
  menuActions.push({
    label: t('player.autoplay'),
    selected: autoplay,
    onPress: () => {
      setMenuOpen(false);
      const next = !autoplay;
      setAutoplay(next);
      setAutoplayOn(next).catch(() => {
        // Saving failed, so it is on again next time. The run this sitting
        // follows the choice either way, which is what was asked for.
      });
      setNote(next ? t('player.autoplayOn') : t('player.autoplayOff'));
    },
  });

  if (isTs && assetId) {
    menuActions.push({
      label: t('player.convert'),
      onPress: () => {
        setMenuOpen(false);
        navigation.navigate('ConvertToMp4', { assetId, title: title ?? '' });
      },
    });
  }

  menuActions.push({
    label: t('player.fileInfo'),
    onPress: () => {
      setMenuOpen(false);
      showFileInfo();
    },
  });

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


  useEffect(() => {
    let live = true;
    isAutoplayOn().then(on => {
      if (live) setAutoplay(on);
    });
    return () => {
      live = false;
    };
  }, []);

  // Only a transport stream is offered the conversion. Read from the bytes,
  // not the name: one of them is called .mp4.
  useEffect(() => {
    setIsTs(false);
    if (assetId === undefined) return;
    let live = true;
    isTransportStream(uri.replace(/^file:\/\//, '')).then(yes => {
      if (live) setIsTs(yes);
    });
    return () => {
      live = false;
    };
  }, [assetId, uri]);

  // What else is in this folder, so the space under the video is not empty.
  useEffect(() => {
    if (folderId === undefined) return;
    let live = true;
    Promise.all([loadFolderContents(folderId), isReversed(folderId)])
      .then(([result, reversed]) => {
        // Same list as the grid, so the same order as the grid.
        if (live) setSiblings(applyOrder(result.items, reversed));
      })
      .catch(() => {
        // Not worth reporting: the list is an extra, and the video plays
        // whether or not we can say what sits beside it.
      });
    return () => {
      live = false;
    };
  }, [folderId]);

  // Hide the controls again while playback runs. Paused, ended or failed they
  // stay up: there is nothing to watch underneath them.
  useEffect(() => {
    if (!controlsVisible || paused || ended || failed || speedOpen) return;
    // Controls that vanish under the finger mid-drag would take the bar with
    // them.
    if (scrubbing !== null) return;
    const timer = setTimeout(
      () => setControlsVisible(false),
      CONTROLS_TIMEOUT_MS,
    );
    return () => clearTimeout(timer);
  }, [controlsVisible, paused, ended, failed, speedOpen, scrubbing]);

  /**
   * Full screen turns the display to suit the video, the way a phone player
   * is expected to: a tall video stays upright and fills the screen, a wide
   * one turns the screen sideways rather than sitting letterboxed in it.
   *
   * The Activity declares orientation and screenSize in its configChanges,
   * so turning does not restart it and playback carries on across the turn.
   */
  useEffect(() => {
    if (!fullscreen) {
      unlockOrientation();
      return;
    }
    if (portraitVideo) lockPortrait();
    else lockLandscape();
  }, [fullscreen, portraitVideo]);

  // Leaving the screen while still sideways would hand the rest of the app a
  // turned display.
  useEffect(() => unlockOrientation, []);

  // Back leaves full screen first, and only then the screen. Without this it
  // would exit straight to the folder, still sideways for a moment.
  useEffect(() => {
    if (!fullscreen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setFullscreen(false);
      return true;
    });
    return () => sub.remove();
  }, [fullscreen]);

  const onLoad = useCallback((data: OnLoadData) => {
    setDuration(data.duration);
    // Which way full screen should turn. naturalSize is the decoded picture,
    // so it already accounts for a rotation flag in the file.
    const w = Number(data.naturalSize?.width ?? 0);
    const h = Number(data.naturalSize?.height ?? 0);
    if (w > 0 && h > 0) setPortraitVideo(h > w);
  }, []);

  const onProgress = useCallback((data: OnProgressData) => {
    // A drag owns the bar while it lasts. Letting playback write here too
    // would drag the thumb back under the finger every quarter second.
    if (scrubbingRef.current !== null) return;
    // Right after a seek, a report that was already on its way from before
    // it arrives showing the old position and would pull the thumb back to
    // it. For a moment, only believe a report that is near where the seek
    // was aimed. Playback gets the thumb back as soon as that window ends.
    const seek = lastSeekRef.current;
    if (
      seek !== null &&
      Date.now() - seek.at < SEEK_SETTLE_MS &&
      Math.abs(data.currentTime - seek.target) > SEEK_NEAR_S
    ) {
      return;
    }
    setPosition(data.currentTime);
  }, []);

  const onEnd = useCallback(() => {
    const next = nextVideoRef.current;
    const start = openItemRef.current;
    if (autoplayRef.current && next !== null && start !== null) {
      start(next);
      return;
    }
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

  const lastTapRef = useRef(0);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      if (jumpTimerRef.current) clearTimeout(jumpTimerRef.current);
    },
    [],
  );

  /**
   * Jump [delta] seconds from where playback is now, for a double tap.
   *
   * Measured from the ref rather than from the last jump, so two taps in a
   * row move twice -- but each starts from what onProgress last reported, so
   * tapping faster than a quarter of a second apart lands twice in the same
   * place. Clamped to the file: a jump past the end would end it, which is
   * not what someone skipping forward asked for.
   */
  const seekBy = useCallback((delta: number) => {
    const total = durationRef.current;
    if (total <= 0) return;
    const target = Math.min(total - 0.5, Math.max(0, positionRef.current + delta));
    videoRef.current?.seek(target);
    lastSeekRef.current = { target, at: Date.now() };
    setPosition(target);
    positionRef.current = target;
    setEnded(false);
    setJumped(delta);
    if (jumpTimerRef.current) clearTimeout(jumpTimerRef.current);
    jumpTimerRef.current = setTimeout(() => {
      jumpTimerRef.current = null;
      setJumped(null);
    }, JUMP_SHOWN_MS);
  }, []);

  /**
   * One tap works the controls; two jump, or pause in the middle.
   *
   * A single tap brings the controls up and the pause button with them, which
   * is where pausing lives; a double tap on either side jumps, and one in the
   * middle pauses outright, which is what a double tap did everywhere before
   * the jumps were added. Showing the controls does not wait on the
   * double-tap window, so the first tap answers at once; only hiding waits,
   * since that tap may yet turn out to be the first of a pair and hiding the
   * controls underneath a pause would be the wrong half.
   *
   * The width is read from state rather than the tap, because a tap only
   * says where it landed, not how wide the thing it landed on is. Before the
   * surface has been measured every tap counts as the middle, which is the
   * behaviour this had all along.
   */
  const onSurfacePress = useCallback((x: number) => {
    const now = Date.now();
    if (now - lastTapRef.current < DOUBLE_TAP_MS) {
      lastTapRef.current = 0;
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      const width = surface.width;
      if (width > 0 && x < width * JUMP_EDGE) {
        seekBy(-BACK_SECONDS);
        return;
      }
      if (width > 0 && x > width * (1 - JUMP_EDGE)) {
        seekBy(FORWARD_SECONDS);
        return;
      }
      togglePlay();
      setControlsVisible(true);
      return;
    }
    lastTapRef.current = now;
    if (!controlsVisible) {
      setControlsVisible(true);
      return;
    }
    hideTimerRef.current = setTimeout(() => {
      hideTimerRef.current = null;
      setControlsVisible(false);
    }, DOUBLE_TAP_MS);
  }, [controlsVisible, seekBy, surface.width, togglePlay]);

  const onTrackLayout = useCallback((e: LayoutChangeEvent) => {
    setTrackWidth(e.nativeEvent.layout.width);
  }, []);

  /**
   * Dragging the bar, and tapping it, which is the same gesture with no
   * movement in it.
   *
   * PanResponder is built once and keeps the closure it was built with, so
   * the width and duration it needs are read from refs rather than captured.
   * Rebuilding it on every change would hand the gesture to a new responder
   * mid-drag.
   *
   * The move is measured as a distance from where the finger went down
   * rather than from its position on screen: locationX during a move is
   * reported against whichever view is under the finger, which stops being
   * this one as soon as the drag leaves the bar -- and dragging past the end
   * of the bar is exactly what someone does when they want the end.
   */
  /**
   * Move the picture to follow the thumb while it is still held. At most one
   * seek every LIVE_SEEK_MS: a seek takes 80 to 500 ms here, and asking for
   * one per touch event (about every 16 ms) would queue far more than the
   * player can answer, and each new one cancels the last, so nothing would
   * ever get drawn.
   */
  const followThumb = useCallback((ratio: number) => {
    const total = durationRef.current;
    if (total <= 0) return;
    const now = Date.now();
    if (now - lastLiveSeekRef.current < LIVE_SEEK_MS) return;
    lastLiveSeekRef.current = now;
    videoRef.current?.seek(Math.min(1, Math.max(0, ratio)) * total);
  }, []);

  const seekTo = useCallback((ratio: number) => {
    const total = durationRef.current;
    if (total <= 0) return;
    const target = Math.min(1, Math.max(0, ratio)) * total;
    videoRef.current?.seek(target);
    lastSeekRef.current = { target, at: Date.now() };
    // Move the thumb now instead of waiting for the next onProgress, or the
    // bar visibly springs back before it catches up.
    setPosition(target);
    setEnded(false);
  }, []);


  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,

        onPanResponderGrant: event => {
          const width = trackWidthRef.current;
          if (durationRef.current <= 0 || width <= 0) return;
          const ratio = clamp(event.nativeEvent.locationX / width);
          grabbedAtRef.current = ratio;
          setControlsVisible(true);
          setScrubbing(ratio);
          // Sound chops when the position is thrown around under it, so hold
          // playback still for the drag and put it back afterwards.
          resumeAfterDragRef.current = !pausedRef.current;
          if (!pausedRef.current) setPaused(true);
          lastLiveSeekRef.current = 0;
        },

        onPanResponderMove: (_event, gesture) => {
          const width = trackWidthRef.current;
          if (width <= 0 || grabbedAtRef.current === null) return;
          const ratio = clamp(grabbedAtRef.current + gesture.dx / width);
          setScrubbing(ratio);
          followThumb(ratio);
        },

        onPanResponderRelease: () => {
          const ratio = scrubbingRef.current;
          if (ratio !== null) seekTo(ratio);
          grabbedAtRef.current = null;
          setScrubbing(null);
          if (resumeAfterDragRef.current) setPaused(false);
          resumeAfterDragRef.current = false;
        },

        onPanResponderTerminate: () => {
          // Something took the gesture away mid-drag. Seek to where the
          // finger got to rather than snapping back to where it started,
          // which is what the user was aiming at either way.
          const ratio = scrubbingRef.current;
          if (ratio !== null) seekTo(ratio);
          grabbedAtRef.current = null;
          setScrubbing(null);
          if (resumeAfterDragRef.current) setPaused(false);
          resumeAfterDragRef.current = false;
        },
      }),
    [seekTo, followThumb],
  );

  /** Switch to another item in the folder without leaving the screen. */
  const openItem = useCallback(
    (item: MediaItem) => {
      if (item.type === 'photo') {
        if (item.assetId !== undefined && folderId !== undefined) {
          navigation.navigate('Photo', {
            assetId: item.assetId,
            folderId,
          });
        }
        return;
      }
      setCurrent({
        uri: item.uri,
        assetId: item.assetId,
        title: item.filename,
      });
      setPlayToken(token => token + 1);
      setPosition(0);
      setDuration(0);
      setEnded(false);
      setFailed(false);
      setPaused(false);
      setNote(null);
      setControlsVisible(true);
    },
    [folderId, navigation],
  );

  const speedOptions: PopoverOption[] = RATES.map(value => ({
    label: `${value}×`,
    selected: value === rate,
    onPress: () => {
      setRate(value);
      setSpeedOpen(false);
      setControlsVisible(true);
    },
  }));

  // Measured when the button is pressed, not when it is laid out: the row
  // rides in a list header, so its position on screen moves with the scroll.
  const openSpeed = useCallback(() => {
    speedButtonRef.current?.measureInWindow((x, y, width, height) => {
      setSpeedAnchor({ x, y, width, height });
      setSpeedOpen(true);
    });
  }, []);

  const playedRatio = duration > 0 ? Math.min(1, position / duration) : 0;
  const progress = scrubbing ?? playedRatio;
  // The elapsed time reads out the drag as it happens, so the bar is not the
  // only thing saying where the finger is.
  const shownTime = scrubbing === null ? position : scrubbing * duration;
  const upNext = siblings.filter(item =>
    assetId === undefined ? item.uri !== uri : item.assetId !== assetId,
  );

  /**
   * The video after this one in the folder, in the order the grid shows.
   *
   * Photos in between are stepped over rather than stopping the run: a
   * photo is not something that ends, so autoplay has nothing to hand it.
   */
  const here = siblings.findIndex(item =>
    assetId === undefined ? item.uri === uri : item.assetId === assetId,
  );
  const nextVideo =
    here < 0
      ? null
      : (siblings.slice(here + 1).find(item => item.type === 'video') ?? null);

  autoplayRef.current = autoplay;
  nextVideoRef.current = nextVideo;
  openItemRef.current = openItem;

  const listHeader = (
    <View>
      {note !== null ? (
        <View style={styles.infoCard}>
          <Text style={styles.infoStrong}>{note}</Text>
        </View>
      ) : null}

      {fileInfo !== null ? (
        <Pressable
          style={styles.infoCard}
          onPress={() => setFileInfo(null)}
          accessibilityRole="button"
          accessibilityLabel={t('common.done')}>
          <Text style={styles.infoPath} selectable>
            {fileInfo}
          </Text>
        </Pressable>
      ) : null}

      {upNext.length > 0 ? (
        <Text style={styles.sectionTitle}>{t('player.upNext')}</Text>
      ) : null}
    </View>
  );

  return (
    <View style={styles.root}>
      <StatusBar hidden />

      {!fullscreen ? (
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
      ) : null}

      <View
        style={fullscreen ? styles.surfaceFull : styles.surface}
        onLayout={onSurfaceLayout}>
        {/*
          The touches are taken here rather than by a layer over the top.
          ExoPlayer's surface swallows them on Android, so something has to
          sit in front of it either way; this also carries the transform, and
          the controls still render after it and take their own taps first.
        */}
        <ZoomableSurface
          width={surface.width}
          height={surface.height}
          onTap={onSurfacePress}
          resetKey={`${uri}#${playToken}#${fullscreen ? 'full' : 'inline'}`}
          accessibilityLabel={t('player.surfaceHint')}>
          <Video
            // A new player per item, rather than a new source in the old one.
            key={`${uri}#${playToken}`}
            ref={videoRef}
            source={{ uri }}
            style={StyleSheet.absoluteFill}
            paused={paused}
            rate={rate}
            resizeMode="contain"
            // A SurfaceView is its own compositing layer and ignores a parent
            // transform, so nothing above could scale it. A TextureView draws
            // into the view tree and moves with it. The cost is a further
            // composition pass on every frame, for every video, whether or
            // not anyone zooms -- and the mode cannot be changed without
            // rebuilding the player, which would restart playback.
            viewType={ViewType.TEXTURE}
            onLoad={onLoad}
            onProgress={onProgress}
            onEnd={onEnd}
            onError={onError}
            progressUpdateInterval={250}
          />
        </ZoomableSurface>

        {/*
          What the last double tap did, for the moment after it. Without it a
          jump is indistinguishable from the video having glitched, and there
          is nothing else on screen that says which side was hit.
        */}
        {jumped !== null ? (
          <View
            pointerEvents="none"
            style={[
              styles.jump,
              jumped < 0 ? styles.jumpLeft : styles.jumpRight,
            ]}>
            <Text style={styles.jumpText}>
              {jumped < 0
                ? t('player.jumpBack', { seconds: String(-jumped) })
                : t('player.jumpForward', { seconds: String(jumped) })}
            </Text>
          </View>
        ) : null}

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

            <View
              style={[
                styles.progressWrap,
                fullscreen && { bottom: insets.bottom + 10 },
              ]}>
              {/*
                The padding is the touch target. A 4dp bar is nothing to aim
                at, and hitSlop does not widen what a PanResponder considers
                its own, only what a Pressable does.
              */}
              <View
                {...panResponder.panHandlers}
                style={styles.trackTouch}
                accessibilityRole="adjustable"
                accessibilityLabel={t('player.seek')}>
                {/*
                  pointerEvents none, so a touch is always reported against the
                  wrapper above. locationX is measured from whichever view is
                  under the finger, and the finger lands on the thumb or the
                  filled part -- children of this view -- so without this a
                  grab on the thumb reads as a position near 0 and the thumb
                  jumps to the start.
                */}
                <View
                  pointerEvents="none"
                  style={styles.track}
                  onLayout={onTrackLayout}>
                  <View
                    style={[styles.trackFill, { width: `${progress * 100}%` }]}
                  />
                  <View
                    style={[
                      styles.thumb,
                      scrubbing !== null && styles.thumbHeld,
                      { left: `${progress * 100}%` },
                    ]}
                  />
                </View>
              </View>
              <View style={styles.times}>
                <Text style={styles.time}>{formatTime(shownTime)}</Text>
                <View style={styles.timesRight}>
                  <Text style={styles.time}>{formatTime(duration)}</Text>
                  <Pressable
                    ref={speedButtonRef}
                    onPress={openSpeed}
                    style={styles.speedButton}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={t('player.speed')}>
                    <Text style={styles.speedLabel}>{rate}×</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setFullscreen(prev => !prev)}
                    style={styles.fullscreenButton}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={
                      fullscreen
                        ? t('player.exitFullscreen')
                        : t('player.fullscreen')
                    }>
                    <Text
                      style={[
                        styles.fullscreenGlyph,
                        fullscreen && styles.fullscreenGlyphOn,
                      ]}>
                      ⛶
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </>
        ) : null}
      </View>

      {!fullscreen ? (
        <FlatList
          data={upNext}
          keyExtractor={item => item.assetId ?? item.uri}
          ListHeaderComponent={listHeader}
          contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => openItem(item)}
              style={styles.row}
              accessibilityRole="button">
              <View style={styles.rowThumb}>
                <Image
                  source={{ uri: item.thumbUri ?? item.uri }}
                  style={styles.rowImage}
                  resizeMode="cover"
                />
                {item.type === 'video' ? (
                  <Text style={styles.rowBadge}>▶</Text>
                ) : null}
              </View>
              <Text style={styles.rowTitle} numberOfLines={2}>
                {item.filename}
              </Text>
            </Pressable>
          )}
        />
      ) : null}

      <ActionSheet
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        actions={menuActions}
      />

      <PickerPopover
        visible={speedOpen}
        onClose={() => setSpeedOpen(false)}
        anchor={speedAnchor}
        options={speedOptions}
        accessibilityLabel={t('common.cancel')}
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
  // Full screen is the whole display, so the picture takes every pixel the
  // window has rather than a 16:9 slice of it.
  surfaceFull: {
    flex: 1,
    backgroundColor: '#000000',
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
  trackTouch: {
    // Room above and below the bar for a finger to land on.
    paddingVertical: 14,
    justifyContent: 'center',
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
  // Grows under the finger, which is both a grip to look at and a sign the
  // bar took the gesture.
  thumbHeld: {
    top: -9,
    width: 22,
    height: 22,
    marginLeft: -11,
    borderRadius: 11,
  },
  times: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  timesRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  time: {
    color: '#FFFFFF',
    fontSize: fontSize.meta,
  },
  speedButton: {
    minWidth: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedLabel: {
    color: '#FFFFFF',
    fontSize: fontSize.meta,
    fontWeight: '700',
  },
  fullscreenButton: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullscreenGlyph: {
    color: '#FFFFFF',
    fontSize: 18,
  },
  fullscreenGlyphOn: {
    color: colors.accent,
  },
  // Set in from the edge it belongs to rather than centred, so it says which
  // half of the video was tapped as well as what happened.
  jump: {
    position: 'absolute',
    top: '45%',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: 999,
    backgroundColor: colors.scrim,
  },
  jumpLeft: {
    left: spacing.xl,
  },
  jumpRight: {
    right: spacing.xl,
  },
  jumpText: {
    color: colors.textPrimary,
    fontSize: fontSize.body,
    fontWeight: '600',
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
  infoCard: {
    marginTop: spacing.md,
    marginHorizontal: 20,
    paddingVertical: spacing.md,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.card,
  },
  // Smaller and lighter than infoStrong: a path is reference material, not a
  // result, and it has to fit several lines without filling the screen.
  infoPath: {
    color: colors.textSecondary,
    fontSize: fontSize.meta,
    lineHeight: 18,
  },
  infoStrong: {
    color: colors.textPrimary,
    fontSize: fontSize.label,
    fontWeight: '600',
  },
  sectionTitle: {
    marginTop: spacing.lg,
    marginBottom: spacing.xs,
    paddingHorizontal: 20,
    color: colors.textSecondary,
    fontSize: fontSize.label,
    fontWeight: '600',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: 20,
  },
  rowThumb: {
    width: 108,
    height: 64,
    borderRadius: radius.card - 6,
    overflow: 'hidden',
    backgroundColor: colors.videoSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowImage: {
    width: '100%',
    height: '100%',
  },
  rowBadge: {
    position: 'absolute',
    color: '#FFFFFF',
    fontSize: 18,
  },
  rowTitle: {
    flex: 1,
    minWidth: 0,
    color: colors.textPrimary,
    fontSize: fontSize.label,
  },
});
