/**
 * Design tokens, taken from the "visual spec" section of the UI design.
 * Every screen reads its values from here; never hard-code a colour in a
 * component.
 * Design: https://claude.ai/artifact/1tueAs9ahpMmcw2PnvydAV
 */

export const colors = {
  /** Screen background */
  background: '#0E1014',
  /** Card surface */
  card: '#181B21',
  /** A surface sitting on a card: the chosen row of a picker */
  surfaceRaised: '#242932',
  /** Bottom tab bar */
  tabBar: '#12151A',
  /** Borders */
  border: '#2A2F38',
  /** Primary text */
  textPrimary: '#F3F4F6',
  /** Secondary text */
  textSecondary: '#A3A9B5',
  /** Accent */
  accent: '#FF8A4C',
  /** Destructive actions */
  danger: '#FF7A7A',
  /** Text on an accent background */
  onAccent: '#1A0E06',
  /** Letterbox behind the video picture */
  videoSurface: '#1C2430',
  /** Scrim behind the on-picture controls */
  scrim: 'rgba(0,0,0,0.55)',
  /** Unplayed part of the progress track */
  track: 'rgba(255,255,255,0.3)',
} as const;

export const radius = {
  card: 14,
  button: 14,
  /** Top corners of a bottom sheet */
  sheet: 20,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/** Minimum touch target; the design calls for 44 x 44 */
export const MIN_TOUCH = 44;

export const fontSize = {
  /** Library page title */
  display: 28,
  title: 24,
  heading: 17,
  body: 15,
  /** Filter chips and text buttons */
  chip: 14,
  label: 13,
  /** Counts and other secondary text on cards */
  meta: 12,
  caption: 11,
} as const;

/** The design reference size, to check layout against */
export const DESIGN_SIZE = { width: 390, height: 844 } as const;
