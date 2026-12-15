import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Animated, StyleSheet } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

const MIN_SCALE = 1;
const MAX_SCALE = 5;
/** What a double tap zooms to from fully out. */
const DOUBLE_TAP_SCALE = 2.5;

/** How far a finger must travel before it counts as a page turn, in points. */
const SWIPE = 60;

/**
 * How far a finger decides which way it is going, in points.
 *
 * Under this, nothing has committed. Past it vertically the swipe is a page
 * turn and this component takes it; past it sideways the pan gives up and the
 * pager underneath gets the drag, so sideways paging keeps working in comic
 * mode with the page following the finger as it always did.
 */
const DIRECTION = 12;

/** The share of the width at each edge that turns a page in comic mode. */
const EDGE = 1 / 3;

type Props = {
  uri: string;
  width: number;
  height: number;
  /** The page being looked at. Only it responds, and leaving resets it. */
  active: boolean;
  /** A single tap, for the surrounding screen to show or hide its chrome. */
  onTap: () => void;
  /** Called when the photo starts or stops being zoomed in. */
  onZoomChange: (zoomed: boolean) => void;
  /**
   * Comic mode: turn the page from here instead of from the pager.
   *
   * Given together or not at all. Present, this component reads the vertical
   * swipes and the two edge taps itself, because every gesture on this photo
   * has to be arbitrated in one place -- a transparent layer over the top
   * would take the pinch and the double tap with it.
   *
   * Sideways swiping is left to the pager even here: this pan only activates
   * once a finger has gone far enough vertically, and gives up if it goes
   * sideways first, so all three ways of turning a page work together.
   *
   * The sides and the swipes do not agree, and are not meant to: left is back
   * and right is on, while up is on and down is back. The sides read as a
   * direction of travel; the swipes move the page itself.
   */
  onPrevious?: () => void;
  onNext?: () => void;
};

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

/**
 * One photo, pinched and dragged.
 *
 * Every gesture runs on the JS thread. Reanimated is what would move this to
 * the UI thread, and it is a large native dependency to add for one screen;
 * gesture-handler alone, which is here already for other reasons, is enough
 * to read the fingers. The transforms go through Animated values rather than
 * state so a pinch does not re-render the tree on every frame.
 *
 * The transform origin is the middle of the page, so a translation of zero
 * is centred whatever the scale.
 */
export function ZoomablePhoto({
  uri,
  width,
  height,
  active,
  onTap,
  onZoomChange,
  onPrevious,
  onNext,
}: Props) {
  // Both handlers or neither; one alone would turn the page one way only.
  const comic = onPrevious !== undefined && onNext !== undefined;
  const scale = useRef(new Animated.Value(1)).current;
  const x = useRef(new Animated.Value(0)).current;
  const y = useRef(new Animated.Value(0)).current;

  // The gestures need the current values to work from, and an Animated.Value
  // cannot be read synchronously, so the same numbers are kept alongside.
  const now = useRef({ scale: 1, x: 0, y: 0 });
  // One snapshot each. Sharing a single one let whichever gesture started
  // later move the other one's ground mid-gesture, and the two of them
  // wrote a different position every frame, which is what made the picture
  // shake rather than move.
  const pinchStart = useRef({ scale: 1, x: 0, y: 0 });
  const panStart = useRef({ scale: 1, x: 0, y: 0 });
  const zoomed = useRef(false);

  /**
   * The same fact as the ref, kept as state so the gestures are rebuilt.
   *
   * The pan has to be switched off entirely while the picture fits, not just
   * made to do nothing: a gesture that is enabled claims the touch even if
   * its handler returns straight away, and that is what stopped the page
   * turn. The ref alone could not do this -- changing it does not rebuild
   * anything, so the pan stayed enabled whatever it said.
   */
  const [zoomedIn, setZoomedIn] = useState(false);

  /**
   * How far the picture may be pushed and still cover the page.
   *
   * Measured against the page rather than the picture inside it: the file's
   * own proportions leave bars at the sides or the top, and this lets the
   * drag reach into them. Being able to pull a little past the picture is a
   * smaller fault than not being able to reach a corner of it.
   */
  const limit = useCallback(
    (value: number, extent: number, atScale: number) => {
      const slack = Math.max(0, (extent * atScale - extent) / 2);
      return clamp(value, -slack, slack);
    },
    [],
  );

  const apply = useCallback(
    (next: { scale: number; x: number; y: number }) => {
      now.current = next;
      scale.setValue(next.scale);
      x.setValue(next.x);
      y.setValue(next.y);

      const isZoomed = next.scale > MIN_SCALE + 0.01;
      if (isZoomed !== zoomed.current) {
        zoomed.current = isZoomed;
        setZoomedIn(isZoomed);
        onZoomChange(isZoomed);
      }
    },
    [onZoomChange, scale, x, y],
  );

  const reset = useCallback(() => {
    apply({ scale: 1, x: 0, y: 0 });
  }, [apply]);

  // Paging away puts the picture back as it was found. Coming back to a
  // photo still blown up and half off the page would be a puzzle.
  useEffect(() => {
    if (!active) reset();
  }, [active, reset]);

  const gesture = useMemo(() => {
    const pinch = Gesture.Pinch()
      .onStart(() => {
        pinchStart.current = { ...now.current };
      })
      .onUpdate(event => {
        const next = clamp(
          pinchStart.current.scale * event.scale,
          MIN_SCALE,
          MAX_SCALE,
        );

        // Hold whatever was under the fingers in place. A point p of the
        // picture sits at p * scale + translate, so pinning the point that
        // was under the focal gives this.
        const focalX = event.focalX - width / 2;
        const focalY = event.focalY - height / 2;
        const ratio = next / pinchStart.current.scale;

        apply({
          scale: next,
          x: limit(focalX - (focalX - pinchStart.current.x) * ratio, width, next),
          y: limit(focalY - (focalY - pinchStart.current.y) * ratio, height, next),
        });
      })
      .onEnd(() => {
        // Pinching back to nothing snaps square rather than leaving the
        // picture a hair off centre and the page refusing to turn.
        if (now.current.scale <= MIN_SCALE + 0.01) reset();
      })
      .runOnJS(true);

    // Built up rather than chained straight through: the limits below apply
    // only while the picture fits the page, and a zoomed one has to be
    // draggable in every direction.
    let pan = Gesture.Pan()
      // Only once there is something to move, or in comic mode, where this
      // is what reads the page turn. While the picture fits the page and the
      // pager owns sideways movement, an enabled pan would take the touch
      // whether or not it did anything with it -- which is what stopped the
      // page turn working at all.
      .enabled(active && (zoomedIn || comic))
      // One finger only. Two fingers are a pinch, and the pinch already
      // moves the picture by holding the point under them; a pan running
      // alongside would be a second opinion about where that picture goes.
      .minPointers(1)
      .maxPointers(1)
      .onStart(() => {
        panStart.current = { ...now.current };
      })
      .onUpdate(event => {
        // In comic mode, a photo that fits the page does not follow the
        // finger: the swipe is a page turn, decided when it ends.
        if (now.current.scale <= MIN_SCALE + 0.01) return;
        apply({
          scale: now.current.scale,
          x: limit(
            panStart.current.x + event.translationX,
            width,
            now.current.scale,
          ),
          y: limit(
            panStart.current.y + event.translationY,
            height,
            now.current.scale,
          ),
        });
      })
      .onEnd(event => {
        if (!comic || now.current.scale > MIN_SCALE + 0.01) return;
        // Up goes on and down goes back, as in any vertical pager: the page
        // follows the finger, so pushing it up brings the next one in. The
        // sideways case never arrives here -- the pan fails before it
        // activates and the pager handles it -- but it is still checked,
        // since a gesture that activated vertically can end up anywhere.
        if (
          Math.abs(event.translationY) < SWIPE ||
          Math.abs(event.translationY) <= Math.abs(event.translationX)
        ) {
          return;
        }
        if (event.translationY < 0) onNext?.();
        else onPrevious?.();
      })
      .runOnJS(true);

    if (comic && !zoomedIn) {
      pan = pan
        .activeOffsetY([-DIRECTION, DIRECTION])
        .failOffsetX([-DIRECTION, DIRECTION]);
    }

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .onEnd(event => {
        if (now.current.scale > MIN_SCALE + 0.01) {
          reset();
          return;
        }
        const next = DOUBLE_TAP_SCALE;
        const focalX = event.x - width / 2;
        const focalY = event.y - height / 2;
        apply({
          scale: next,
          x: limit(focalX - focalX * next, width, next),
          y: limit(focalY - focalY * next, height, next),
        });
      })
      .runOnJS(true);

    const singleTap = Gesture.Tap()
      .numberOfTaps(1)
      .onEnd(event => {
        // The middle still shows and hides the chrome, so there is somewhere
        // to tap that is not a page turn.
        if (comic && event.x < width * EDGE) onPrevious?.();
        else if (comic && event.x > width * (1 - EDGE)) onNext?.();
        else onTap();
      })
      .runOnJS(true);

    return Gesture.Exclusive(
      Gesture.Simultaneous(pinch, pan),
      doubleTap,
      singleTap,
    );
  }, [
    active,
    apply,
    comic,
    height,
    limit,
    onNext,
    onPrevious,
    onTap,
    reset,
    width,
    zoomedIn,
  ]);

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[styles.page, { width, height }]}>
        <Animated.Image
          source={{ uri }}
          resizeMode="contain"
          style={[
            styles.image,
            { transform: [{ translateX: x }, { translateY: y }, { scale }] },
          ]}
        />
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  page: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
  },
});
