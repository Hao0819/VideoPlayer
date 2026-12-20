import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

const MIN_SCALE = 1;
const MAX_SCALE = 5;

type Props = {
  /** The area the content fills, measured by the caller. */
  width: number;
  height: number;
  /**
   * A single tap, handed straight on, with where it landed: pixels from the
   * left edge of the content. The caller needs that to tell one side of the
   * video from the other.
   */
  onTap: (x: number) => void;
  /** Called when the content starts or stops being zoomed in. */
  onZoomChange?: (zoomed: boolean) => void;
  /** Put back to 1x whenever this changes. */
  resetKey?: string | number;
  accessibilityLabel: string;
  children: React.ReactNode;
};

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

/**
 * Anything, pinched and dragged.
 *
 * Written for the video surface, which cannot use ZoomablePhoto: that renders
 * an Image of its own. The two hold the same arithmetic, and the photo could
 * move onto this later -- it is not moved here, because photo zoom has just
 * been got working and this change has no business risking it.
 *
 * It deliberately claims no double tap. The player reads one itself -- a
 * pause or a jump, depending on which side was hit -- and a second opinion
 * about what two taps mean would take that away.
 */
export function ZoomableSurface({
  width,
  height,
  onTap,
  onZoomChange,
  resetKey,
  accessibilityLabel,
  children,
}: Props) {
  const scale = useRef(new Animated.Value(1)).current;
  const x = useRef(new Animated.Value(0)).current;
  const y = useRef(new Animated.Value(0)).current;

  // The gestures need values they can read synchronously, which an
  // Animated.Value is not, so the same numbers are kept alongside.
  const now = useRef({ scale: 1, x: 0, y: 0 });
  const pinchStart = useRef({ scale: 1, x: 0, y: 0 });
  const panStart = useRef({ scale: 1, x: 0, y: 0 });
  const zoomed = useRef(false);

  /**
   * The same fact as the ref, as state, so the gestures are rebuilt.
   *
   * The pan has to be switched off while the content fits, not merely made to
   * do nothing: an enabled gesture claims the touch even when its handler
   * returns straight away, which is how a pan like this one once stopped a
   * pager from ever seeing a drag.
   */
  const [zoomedIn, setZoomedIn] = useState(false);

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
        onZoomChange?.(isZoomed);
      }
    },
    [onZoomChange, scale, x, y],
  );

  const reset = useCallback(() => {
    apply({ scale: 1, x: 0, y: 0 });
  }, [apply]);

  // A new video, or leaving full screen, starts again at 1x. Coming back to a
  // picture still blown up and half off the surface would be a puzzle.
  useEffect(() => {
    reset();
  }, [resetKey, reset]);

  const gesture = useMemo(() => {
    const pinch = Gesture.Pinch()
      .onStart(() => {
        pinchStart.current = { ...now.current };
      })
      .onUpdate(event => {
        const from = pinchStart.current;
        const next = clamp(from.scale * event.scale, MIN_SCALE, MAX_SCALE);

        // Hold the point between the fingers: where it sat before the scale
        // is where it sits after, so the picture grows out of the spot being
        // looked at rather than out of the middle.
        const focalX = event.focalX - width / 2;
        const focalY = event.focalY - height / 2;
        const ratio = next / from.scale;

        apply({
          scale: next,
          x: limit(focalX - (focalX - from.x) * ratio, width, next),
          y: limit(focalY - (focalY - from.y) * ratio, height, next),
        });
      })
      .onEnd(() => {
        if (now.current.scale <= MIN_SCALE + 0.01) reset();
      })
      .runOnJS(true);

    const pan = Gesture.Pan()
      .enabled(zoomedIn)
      // One finger. Two are a pinch, and the pinch already decides where the
      // picture goes by holding the point under them.
      .minPointers(1)
      .maxPointers(1)
      .onStart(() => {
        panStart.current = { ...now.current };
      })
      .onUpdate(event => {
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
      .runOnJS(true);

    // Every tap, including each half of a double tap. What two of them mean
    // is the caller's business, not this component's.
    const tap = Gesture.Tap()
      .numberOfTaps(1)
      .onEnd(event => onTap(event.x))
      .runOnJS(true);

    return Gesture.Exclusive(Gesture.Simultaneous(pinch, pan), tap);
  }, [apply, height, limit, onTap, reset, width, zoomedIn]);

  return (
    <GestureDetector gesture={gesture}>
      <View
        style={StyleSheet.absoluteFill}
        accessible
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onAccessibilityTap={() => onTap(width / 2)}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              transform: [
                { translateX: x },
                { translateY: y },
                { scale: scale },
              ],
            },
          ]}>
          {children}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}
