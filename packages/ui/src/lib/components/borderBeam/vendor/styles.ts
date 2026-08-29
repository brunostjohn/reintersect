import type { SizeConfig, ThemeColors, BorderBeamColorVariant, BorderBeamSize } from './types';

/**
 * Size presets for border radius and dimensions
 */
export const sizePresets: Record<BorderBeamSize, SizeConfig> = {
  sm: {
    borderRadius: 32,
    borderWidth: 1,
    width: 70,
    height: 36,
  },
  md: {
    borderRadius: 16,
    borderWidth: 1,
  },
  line: {
    borderRadius: 16,
    borderWidth: 1,
  },
  'pulse-outside': {
    borderRadius: 16,
    borderWidth: 1,
  },
  'pulse-inner': {
    borderRadius: 16,
    borderWidth: 1,
  },
};

/**
 * Per-size theme presets matching the tuned v5 control panel defaults
 */
export const sizeThemePresets: Record<BorderBeamSize, Record<'dark' | 'light', ThemeColors>> = {
  sm: {
    dark: {
      strokeOpacity: 0.46,
      innerOpacity: 0.24,
      bloomOpacity: 0.38,
      innerShadow: 'rgba(255, 255, 255, 0.3)',
      saturation: 1.2,
    },
    light: {
      strokeOpacity: 0.12,
      innerOpacity: 0.3,
      bloomOpacity: 0.16,
      innerShadow: 'rgba(0, 0, 0, 0.14)',
      saturation: 1.8,
    },
  },
  md: {
    dark: {
      strokeOpacity: 0.26,
      innerOpacity: 0.42,
      bloomOpacity: 0.24,
      innerShadow: 'rgba(255, 255, 255, 0.27)',
      saturation: 1.2,
    },
    light: {
      strokeOpacity: 0.12,
      innerOpacity: 0.26,
      bloomOpacity: 0.34,
      innerShadow: 'rgba(0, 0, 0, 0.14)',
      saturation: 1.5,
    },
  },
  line: {
    dark: {
      strokeOpacity: 1.14,
      innerOpacity: 0.7,
      bloomOpacity: 0.8,
      innerShadow: 'rgba(255, 255, 255, 0.1)',
      saturation: 1.2,
    },
    light: {
      strokeOpacity: 0.16,
      innerOpacity: 0.32,
      bloomOpacity: 0.3,
      innerShadow: 'rgba(0, 0, 0, 0.14)',
      saturation: 1.95,
    },
  },
  // Pulse Outside — outward-blooming breathe (ported from v5 "Breathe Outside Uncropped" / c6)
  'pulse-outside': {
    dark: {
      strokeOpacity: 0.94,
      innerOpacity: 0.34,
      bloomOpacity: 0.3,
      innerShadow: 'transparent',
      saturation: 1.2,
      brightness: 1.9,
      // v5 Card 5 frames the card with a single 1px hairline (its box-shadow at
      // 0.3). Wrapped components here already supply their own ~equivalent 1px
      // border, so the beam must NOT add a second hairline on top or the edge
      // reads brighter than v5. Kept at 0 to match v5's single-hairline look.
      hairlineOpacity: 0,
    },
    light: {
      strokeOpacity: 1.96,
      innerOpacity: 1.04,
      bloomOpacity: 0.42,
      innerShadow: 'transparent',
      saturation: 0.6,
      brightness: 1.7,
      hairlineOpacity: 0,
    },
  },
  // Pulse Inner — contained breathe (ported from v5 "Breathe" / c4)
  'pulse-inner': {
    dark: {
      strokeOpacity: 1.54,
      innerOpacity: 0.44,
      bloomOpacity: 0.66,
      innerShadow: 'transparent',
      saturation: 1.2,
      brightness: 0.75,
    },
    light: {
      strokeOpacity: 0.32,
      innerOpacity: 0.4,
      bloomOpacity: 0.8,
      innerShadow: 'transparent',
      saturation: 0.75,
      brightness: 1.3,
    },
  },
};

/**
 * Color palettes for each color variant
 */
export const colorPalettes = {
  colorful: {
    border: [
      { color: 'rgb(255, 50, 100)', pos: '33% -7.4%', size: '70px 40px' },
      { color: 'rgb(40, 140, 255)', pos: '12% -5%', size: '60px 35px' },
      { color: 'rgb(50, 200, 80)', pos: '2.1% 68.3%', size: '40px 70px' },
      { color: 'rgb(30, 185, 170)', pos: '2.1% 68.3%', size: '20px 35px' },
      { color: 'rgb(100, 70, 255)', pos: '74.4% 100%', size: '180px 32px' },
      { color: 'rgb(40, 140, 255)', pos: '55% 100%', size: '85px 26px' },
      { color: 'rgb(255, 120, 40)', pos: '93.9% 0%', size: '74px 32px' },
      { color: 'rgb(240, 50, 180)', pos: '100% 27.1%', size: '26px 42px' },
      { color: 'rgb(180, 40, 240)', pos: '100% 27.1%', size: '52px 48px' },
    ],
    spike: { primary: 'rgb(255, 60, 80)', secondary: 'rgba(40, 190, 180, 0.98)' },
    spikeLt: { primary: 'rgb(200, 30, 60)', secondary: 'rgb(20, 150, 140)' },
  },
  mono: {
    border: [
      { color: 'rgb(180, 180, 180)', pos: '33% -7.4%', size: '70px 40px' },
      { color: 'rgb(140, 140, 140)', pos: '12% -5%', size: '60px 35px' },
      { color: 'rgb(160, 160, 160)', pos: '2.1% 68.3%', size: '40px 70px' },
      { color: 'rgb(130, 130, 130)', pos: '2.1% 68.3%', size: '20px 35px' },
      { color: 'rgb(170, 170, 170)', pos: '74.4% 100%', size: '180px 32px' },
      { color: 'rgb(150, 150, 150)', pos: '55% 100%', size: '85px 26px' },
      { color: 'rgb(190, 190, 190)', pos: '93.9% 0%', size: '74px 32px' },
      { color: 'rgb(145, 145, 145)', pos: '100% 27.1%', size: '26px 42px' },
      { color: 'rgb(165, 165, 165)', pos: '100% 27.1%', size: '52px 48px' },
    ],
    spike: { primary: 'rgb(200, 200, 200)', secondary: 'rgb(170, 170, 170)' },
    spikeLt: { primary: 'rgb(80, 80, 80)', secondary: 'rgb(120, 120, 120)' },
  },
  ocean: {
    border: [
      { color: 'rgb(100, 80, 220)', pos: '33% -7.4%', size: '70px 40px' },
      { color: 'rgb(60, 120, 255)', pos: '12% -5%', size: '60px 35px' },
      { color: 'rgb(80, 100, 200)', pos: '2.1% 68.3%', size: '40px 70px' },
      { color: 'rgb(50, 140, 220)', pos: '2.1% 68.3%', size: '20px 35px' },
      { color: 'rgb(120, 80, 255)', pos: '74.4% 100%', size: '180px 32px' },
      { color: 'rgb(70, 130, 255)', pos: '55% 100%', size: '85px 26px' },
      { color: 'rgb(140, 100, 240)', pos: '93.9% 0%', size: '74px 32px' },
      { color: 'rgb(90, 110, 230)', pos: '100% 27.1%', size: '26px 42px' },
      { color: 'rgb(130, 70, 255)', pos: '100% 27.1%', size: '52px 48px' },
    ],
    spike: { primary: 'rgb(100, 120, 255)', secondary: 'rgba(130, 100, 220, 0.98)' },
    spikeLt: { primary: 'rgb(60, 60, 180)', secondary: 'rgb(80, 100, 200)' },
  },
  sunset: {
    border: [
      { color: 'rgb(255, 80, 50)', pos: '33% -7.4%', size: '70px 40px' },
      { color: 'rgb(255, 160, 40)', pos: '12% -5%', size: '60px 35px' },
      { color: 'rgb(255, 120, 60)', pos: '2.1% 68.3%', size: '40px 70px' },
      { color: 'rgb(255, 200, 50)', pos: '2.1% 68.3%', size: '20px 35px' },
      { color: 'rgb(255, 100, 80)', pos: '74.4% 100%', size: '180px 32px' },
      { color: 'rgb(255, 180, 60)', pos: '55% 100%', size: '85px 26px' },
      { color: 'rgb(255, 60, 60)', pos: '93.9% 0%', size: '74px 32px' },
      { color: 'rgb(255, 140, 50)', pos: '100% 27.1%', size: '26px 42px' },
      { color: 'rgb(255, 90, 70)', pos: '100% 27.1%', size: '52px 48px' },
    ],
    spike: { primary: 'rgb(255, 140, 80)', secondary: 'rgba(255, 100, 60, 0.98)' },
    spikeLt: { primary: 'rgb(200, 80, 40)', secondary: 'rgb(220, 120, 30)' },
  },
};

/**
 * Small size color palettes (compact gradients for button-sized elements)
 */
/* ──────────────────────────────────────────────────────────────────────────
 * Pulse family (breathing glow, no rotation) — ported from the v5 prototype
 * Card 4 ("pulse-inner", contained) and Card 5 ("pulse-outside", outward bloom).
 *
 * Both effects animate three independent size/drift regions (g1/g2/g3) and four
 * per-quadrant opacity oscillators (tl/tr/bl/br) on desynced periods, plus a
 * global height oscillator (gh) and a hue-shift filter. The gradient COLORS come
 * from the shared `colorPalettes` (so every color variant + strength works), while
 * the geometry below (sizes/positions/region/quadrant) is identical across colors.
 * ──────────────────────────────────────────────────────────────────────────*/

type PulseRegion = 1 | 2 | 3;
type PulseQuad = 'tl' | 'tr' | 'bl' | 'br';

// Which size-region (g1/g2/g3) and opacity-quadrant each of the 9 palette
// gradients belongs to (taken from the v5 Card 4 ::after ordering).
export const PULSE_RING_MAP: { region: PulseRegion; quad: PulseQuad }[] = [
  { region: 1, quad: 'tl' },
  { region: 2, quad: 'tl' },
  { region: 3, quad: 'bl' },
  { region: 1, quad: 'bl' },
  { region: 2, quad: 'br' },
  { region: 3, quad: 'br' },
  { region: 1, quad: 'tr' },
  { region: 2, quad: 'tr' },
  { region: 3, quad: 'tr' },
];

// Card 4 inner-perimeter (::before) gradient sizes — slightly smaller than the ring.
export const PULSE_INNER_SIZES: [number, number][] = [
  [65, 35], [55, 30], [35, 65], [15, 30], [173, 28], [80, 22], [69, 28], [22, 38], [47, 44],
];

export interface PulseGradientDef {
  ci: number; // index into colorPalettes[variant].border
  region: PulseRegion;
  quad: PulseQuad;
  w: number;
  h: number;
  x?: string; // explicit position (outer effect); falls back to palette pos
  y?: string;
}

// Card 4 bloom — 7 of the 9 colors, expanded sizes (positions come from palette).
export const PULSE_INNER_BLOOM: PulseGradientDef[] = [
  { ci: 0, region: 1, quad: 'tl', w: 84, h: 48 },
  { ci: 1, region: 2, quad: 'tl', w: 72, h: 42 },
  { ci: 2, region: 3, quad: 'bl', w: 48, h: 84 },
  { ci: 4, region: 2, quad: 'br', w: 216, h: 38 },
  { ci: 5, region: 3, quad: 'br', w: 102, h: 31 },
  { ci: 6, region: 1, quad: 'tr', w: 89, h: 38 },
  { ci: 8, region: 3, quad: 'tr', w: 62, h: 58 },
];

// Card 5 outward core (::after hairline + ::before glow share this edge-positioned set).
export const PULSE_OUTER_CORE: PulseGradientDef[] = [
  { ci: 0, region: 1, quad: 'tl', w: 80, h: 19, x: '27%', y: '0%' },
  { ci: 6, region: 2, quad: 'tr', w: 74, h: 11, x: '73%', y: '-1%' },
  { ci: 7, region: 3, quad: 'tr', w: 15, h: 44, x: '100%', y: '33%' },
  { ci: 8, region: 1, quad: 'br', w: 19, h: 38, x: '101%', y: '72%' },
  { ci: 4, region: 2, quad: 'br', w: 84, h: 13, x: '67%', y: '100%' },
  { ci: 1, region: 3, quad: 'bl', w: 60, h: 21, x: '24%', y: '101%' },
  { ci: 2, region: 1, quad: 'bl', w: 17, h: 40, x: '0%', y: '60%' },
  { ci: 3, region: 2, quad: 'tl', w: 13, h: 32, x: '-1%', y: '28%' },
];

// Card 5 outward bloom — wider/blurred halo (7 gradients).
export const PULSE_OUTER_BLOOM: PulseGradientDef[] = [
  { ci: 0, region: 1, quad: 'tl', w: 110, h: 30, x: '27%', y: '3%' },
  { ci: 6, region: 2, quad: 'tr', w: 100, h: 20, x: '73%', y: '1%' },
  { ci: 7, region: 3, quad: 'tr', w: 26, h: 62, x: '100%', y: '33%' },
  { ci: 8, region: 1, quad: 'br', w: 30, h: 56, x: '101%', y: '72%' },
  { ci: 4, region: 2, quad: 'br', w: 120, h: 22, x: '67%', y: '99%' },
  { ci: 1, region: 3, quad: 'bl', w: 88, h: 32, x: '24%', y: '99%' },
  { ci: 2, region: 1, quad: 'bl', w: 28, h: 58, x: '0%', y: '60%' },
];

function fmtNum(v: number): string {
  return (+v.toFixed(3)).toString();
}

// Convert an `rgb()` palette color into `rgba()` whose alpha is the live quadrant
// opacity custom property, so the gradient breathes per-quadrant.
function withAlphaVar(color: string, quad: PulseQuad, id: string): string {
  const m = color.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/);
  const rgb = m ? `${m[1]}, ${m[2]}, ${m[3]}` : '255, 255, 255';
  return `rgba(${rgb}, var(--bop-${quad}-${id}))`;
}

function pulseGrad(
  color: string,
  w: number,
  h: number,
  region: PulseRegion,
  quad: PulseQuad,
  x: string,
  y: string,
  id: string
): string {
  // `--pulse-glow-sx/sy` (set inline by the component for pulse-outside) scale the
  // blob WIDTH/HEIGHT to the measured element size, so the glow fits any component.
  // Positions stay percentage-based, so blobs keep hugging the element's edges.
  // Defaults to 1 (e.g. pulse-inner never sets them), leaving geometry unchanged.
  // `--pulse-glow-boost` is a consumer hook: a relative multiplier on top of the
  // measured scale, so the glow can be intensified proportionally on any element.
  return `radial-gradient(ellipse calc(${w}px * var(--bw${region}-${id}) * var(--pulse-glow-sx, 1) * var(--pulse-glow-boost, 1)) calc(${h}px * var(--bh${region}-${id}) * var(--bgh-${id}) * var(--pulse-glow-sy, 1) * var(--pulse-glow-boost, 1)) at calc(${x} + var(--bx${region}-${id})) calc(${y} + var(--by${region}-${id})), ${withAlphaVar(color, quad, id)}, transparent)`;
}

// The 9-gradient perimeter ring (Card 4 ::after / Card 5 stroke share this) —
// positions + sizes come straight from the palette, region/quad from PULSE_RING_MAP.
function pulseRingGradients(variant: BorderBeamColorVariant, id: string): string {
  return colorPalettes[variant].border
    .map((c, i) => {
      const { region, quad } = PULSE_RING_MAP[i];
      const [x, y] = c.pos.split(' ');
      const [w, h] = c.size.split(' ').map(parseFloat);
      return pulseGrad(c.color, w, h, region, quad, x, y, id);
    })
    .join(',\n    ');
}

// Card 4 inner-perimeter gradients (smaller sizes) plus the bright corner accents.
function pulseInnerGradients(variant: BorderBeamColorVariant, id: string, isDark: boolean): string {
  const palette = colorPalettes[variant].border;
  const grads = palette.map((c, i) => {
    const { region, quad } = PULSE_RING_MAP[i];
    const [x, y] = c.pos.split(' ');
    const [w, h] = PULSE_INNER_SIZES[i];
    return pulseGrad(c.color, w, h, region, quad, x, y, id);
  });
  const cornerRGB = isDark ? '255, 255, 255' : '0, 0, 0';
  const cornerAlpha = isDark ? 0.18 : 0.08;
  const corners: [string, string, PulseQuad][] = [
    ['0%', '0%', 'tl'],
    ['100%', '0%', 'tr'],
    ['0%', '100%', 'bl'],
    ['100%', '100%', 'br'],
  ];
  const cornerGrads = corners.map(
    ([x, y, q]) =>
      `radial-gradient(ellipse 60px 60px at ${x} ${y}, rgba(${cornerRGB}, calc(${cornerAlpha} * var(--bop-${q}-${id}))), transparent 70%)`
  );
  return [...grads, ...cornerGrads].join(',\n    ');
}

// Emit a fixed gradient table (used by inner bloom + both outer layers).
function pulseTableGradients(
  table: PulseGradientDef[],
  variant: BorderBeamColorVariant,
  id: string
): string {
  const palette = colorPalettes[variant].border;
  return table
    .map(e => {
      const c = palette[e.ci];
      const [px, py] = c.pos.split(' ');
      return pulseGrad(c.color, e.w, e.h, e.region, e.quad, e.x ?? px, e.y ?? py, id);
    })
    .join(',\n    ');
}

// Frozen variant of the bloom gradients: emits literal sizes/positions with a
// fixed per-blob alpha (the time-average of the breathing range) instead of the
// live `var(--bw…/--bop…)` custom properties. Because the bloom's background no
// longer changes per frame, its heavily-blurred bitmap is painted ONCE and cached
// by the compositor rather than re-rasterized 60–120×/sec — the single biggest
// per-frame cost in the pulse effect.
function pulseTableGradientsStatic(
  table: PulseGradientDef[],
  variant: BorderBeamColorVariant,
  frozenAlpha: number
): string {
  const palette = colorPalettes[variant].border;
  const a = +frozenAlpha.toFixed(3);
  return table
    .map(e => {
      const c = palette[e.ci];
      const [px, py] = c.pos.split(' ');
      const x = e.x ?? px;
      const y = e.y ?? py;
      const m = c.color.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/);
      const rgb = m ? `${m[1]}, ${m[2]}, ${m[3]}` : '255, 255, 255';
      // Scale the blob to the measured element via `--pulse-glow-sx/sy` (same as
      // the live stroke/core layers). The var only changes on resize, so the
      // blurred bloom bitmap is still painted once and cached between resizes.
      // Defaults to 1 (pulse-inner never sets it), leaving inner geometry as-is.
      return `radial-gradient(ellipse calc(${e.w}px * var(--pulse-glow-sx, 1) * var(--pulse-glow-boost, 1)) calc(${e.h}px * var(--pulse-glow-sy, 1) * var(--pulse-glow-boost, 1)) at ${x} ${y}, rgba(${rgb}, ${a}), transparent)`;
    })
    .join(',\n    ');
}

// Pauses every animation on an instance (wrapper + pseudo layers + bloom) when it
// carries the `data-paused` attribute. Driven by an IntersectionObserver so beams
// that are scrolled offscreen stop doing per-frame paint work entirely.
function pausedAnimationsRule(id: string): string {
  return `
[data-beam="${id}"][data-paused],
[data-beam="${id}"][data-paused]::after,
[data-beam="${id}"][data-paused]::before,
[data-beam="${id}"][data-paused] [data-beam-bloom] {
  animation-play-state: paused !important;
}`;
}

// @property registrations for all per-instance pulse custom properties.
function pulsePropertyRegs(id: string): string {
  const numbers = ['bw1', 'bh1', 'bw2', 'bh2', 'bw3', 'bh3', 'bgh', 'bop-tl', 'bop-tr', 'bop-bl', 'bop-br'];
  const lengths = ['bx1', 'by1', 'bx2', 'by2', 'bx3', 'by3'];
  const numReg = numbers
    .map(
      n => `@property --${n}-${id} {\n  syntax: "<number>";\n  initial-value: 1;\n  inherits: true;\n}`
    )
    .join('\n\n');
  const lenReg = lengths
    .map(
      n => `@property --${n}-${id} {\n  syntax: "<length>";\n  initial-value: 0px;\n  inherits: true;\n}`
    )
    .join('\n\n');
  return `${numReg}\n\n${lenReg}\n\n@property --beam-opacity-${id} {\n  syntax: "<number>";\n  initial-value: 0;\n  inherits: true;\n}\n\n@property --beam-hue-${id} {\n  syntax: "<angle>";\n  initial-value: 0deg;\n  inherits: true;\n}`;
}

// ── Pulse breathing driver ───────────────────────────────────────────────────
// The breathing motion (size/drift/quadrant-opacity/height) and the slow hue
// drift used to run as ~15 per-instance CSS `@property` keyframe animations at
// the display refresh rate (60–120 Hz). Because each value feeds the painted
// gradients/filters, that meant repainting the breathing layers 60–120×/sec.
// The motion is very slow (1.6–6.4 s periods), so we instead drive the same CSS
// vars from a single shared requestAnimationFrame loop throttled to ~30 fps
// (see pulseDriver.ts). This halves the paint frequency on 60 Hz displays and
// quarters it on 120 Hz, with no perceptible change to the breathing.

/** A single sinusoidal oscillator that ping-pongs a CSS var between `a` and `b`. */
export interface PulseOscillatorDef {
  prop: string;
  a: number;
  b: number;
  /** Full period in seconds. */
  period: number;
  /** Phase offset in seconds (desyncs otherwise-identical oscillators). */
  delay: number;
  /** '' for unitless <number> vars, 'px' for <length> drift vars. */
  unit: '' | 'px';
}

export interface PulseDriverConfig {
  oscillators: PulseOscillatorDef[];
  /**
   * Hue motion driven into `--beam-hue-<id>`; null when colors are static.
   * `continuous` rotates a full 360° loop over `period` (so every palette color
   * cycles through every edge for a lively, ever-changing wash); otherwise it
   * ping-pongs between -range and +range.
   */
  hue: { prop: string; range: number; period: number; continuous?: boolean } | null;
}

/** Theme/size/duration-tuned breathing parameters (shared by CSS + JS driver). */
export function pulseParams(size: BorderBeamSize, theme: 'dark' | 'light', duration: number) {
  const isDark = theme === 'dark';
  const durScale = duration / 2.3;
  if (size === 'pulse-inner') {
    return {
      sp: 0.28,
      dr: isDark ? 33 : 40,
      op: isDark ? 0.48 : 0.45,
      gh: isDark ? 0.34 : 0.22,
      bs: (isDark ? 1.9 : 2.6) * durScale,
      ss: (isDark ? 2.6 : 4.6) * durScale,
      ghs: (isDark ? 2.4 : 5.5) * durScale,
      // Full hue revolution period (seconds) — colors continuously cycle.
      huePeriod: 16,
    };
  }
  return {
    sp: isDark ? 0.28 : 0.36,
    dr: isDark ? 14 : 19,
    op: isDark ? 0.46 : 0,
    gh: isDark ? 0.16 : 0.58,
    bs: (isDark ? 2.3 : 3.7) * durScale,
    ss: (isDark ? 6.4 : 4.6) * durScale,
    ghs: (isDark ? 2.4 : 3.8) * durScale,
    // Full hue revolution period (seconds) — colors continuously cycle.
    huePeriod: 14,
  };
}

/** Build the oscillator table for an instance (matches the former keyframes). */
export function pulseOscillatorDefs(id: string, p: ReturnType<typeof pulseParams>): PulseOscillatorDef[] {
  const { sp, dr, op, gh, bs, ss, ghs } = p;
  return [
    { prop: `--bw1-${id}`, a: 1 - sp, b: 1 + sp * 1.1, period: ss * 0.9, delay: 0, unit: '' },
    { prop: `--bh1-${id}`, a: 1 + sp * 0.9, b: 1 - sp * 0.85, period: ss * 1.26, delay: 0, unit: '' },
    { prop: `--bx1-${id}`, a: -dr, b: dr * 0.9, period: bs * 1.6, delay: 0, unit: 'px' },
    { prop: `--by1-${id}`, a: dr * 0.55, b: -dr * 0.7, period: bs * 1.6, delay: 0, unit: 'px' },
    { prop: `--bw2-${id}`, a: 1 + sp, b: 1 - sp * 0.85, period: ss * 1.1, delay: 0, unit: '' },
    { prop: `--bh2-${id}`, a: 1 - sp * 0.8, b: 1 + sp * 1.05, period: ss * 0.81, delay: 0, unit: '' },
    { prop: `--bx2-${id}`, a: dr * 0.8, b: -dr * 0.9, period: bs * 1.88, delay: 0, unit: 'px' },
    { prop: `--by2-${id}`, a: -dr, b: dr * 0.65, period: bs * 1.88, delay: 0, unit: 'px' },
    { prop: `--bw3-${id}`, a: 1 - sp * 0.6, b: 1 + sp * 1.15, period: ss * 0.98, delay: 0, unit: '' },
    { prop: `--bh3-${id}`, a: 1 + sp * 0.75, b: 1 - sp, period: ss * 1.4, delay: 0, unit: '' },
    { prop: `--bx3-${id}`, a: -dr * 0.6, b: dr, period: bs * 1.45, delay: 0, unit: 'px' },
    { prop: `--by3-${id}`, a: -dr * 0.85, b: dr * 0.45, period: bs * 1.45, delay: 0, unit: 'px' },
    { prop: `--bgh-${id}`, a: 1 - gh, b: 1 + gh, period: ghs, delay: 0, unit: '' },
    { prop: `--bop-tl-${id}`, a: 1 - op, b: 1, period: bs, delay: 0, unit: '' },
    { prop: `--bop-tr-${id}`, a: 1 - op, b: 1, period: bs * 1.32, delay: bs * 0.28, unit: '' },
    { prop: `--bop-bl-${id}`, a: 1 - op, b: 1, period: bs * 0.84, delay: bs * 0.55, unit: '' },
    { prop: `--bop-br-${id}`, a: 1 - op, b: 1, period: bs * 1.58, delay: bs * 0.83, unit: '' },
  ];
}

/**
 * Returns the runtime config the JS driver needs to animate a pulse instance,
 * or null for non-pulse sizes. Kept in sync with the CSS by sharing pulseParams.
 */
export function getPulseDriverConfig(
  size: BorderBeamSize,
  theme: 'dark' | 'light',
  duration: number,
  hueRange: number,
  staticColors: boolean,
  id: string
): PulseDriverConfig | null {
  if (size !== 'pulse-inner' && size !== 'pulse-outside') return null;
  const p = pulseParams(size, theme, duration);
  return {
    oscillators: pulseOscillatorDefs(id, p),
    // Pulse colors continuously rotate a full hue circle so the palette is never
    // pinned to fixed edges (no more "always red top-right / green left").
    hue: staticColors
      ? null
      : { prop: `--beam-hue-${id}`, range: 360, period: p.huePeriod, continuous: true },
  };
}

// Only the (short, one-shot) fade is still a CSS animation; the breathing is
// driven from JS so it can be frame-rate capped and paused offscreen.
function pulseWrapperAnimation(id: string, fadeName: string, fadeDur: number): string {
  return `  animation: ${fadeName}-${id} ${fadeDur}s ease forwards;`;
}

interface GenerateStylesOptions {
  id: string;
  borderRadius: number;
  borderWidth: number;
  duration: number;
  strokeOpacity: number;
  innerOpacity: number;
  bloomOpacity: number;
  innerShadow: string;
  size: BorderBeamSize;
  colorVariant: BorderBeamColorVariant;
  staticColors: boolean;
  brightness: number;
  saturation: number;
  hueRange: number;
  theme: 'dark' | 'light';
  /** Opacity of the 1px hairline outline (pulse-outside only). Falls back to 0. */
  hairlineOpacity?: number;
}

/**
 * Generate complete CSS for a BorderBeam instance
 */
export function generateBeamCSS(options: GenerateStylesOptions): string {
  const { size } = options;

  if (size === 'pulse-outside') {
    return generatePulseOuterVariantCSS(options);
  }

  return generatePulseInnerVariantCSS(options);
}

/**
 * Pulse Inner — contained breathing glow (port of v5 Card 4).
 * A full colorful perimeter ring (::after), an inner perimeter glow with corner
 * accents (::before), and a soft blurred bloom, all clipped inside the element.
 */
function generatePulseInnerVariantCSS(options: GenerateStylesOptions): string {
  const {
    id, borderRadius, borderWidth, duration,
    strokeOpacity, innerOpacity, bloomOpacity,
    colorVariant, staticColors, brightness, saturation, hueRange, theme,
  } = options;

  const isDark = theme === 'dark';

  const monoMul = colorVariant === 'mono' ? 0.5 : 1.0;
  const sStroke = (strokeOpacity * monoMul).toFixed(2);
  const sInner = (innerOpacity * monoMul).toFixed(2);
  const sBloom = (bloomOpacity * monoMul).toFixed(2);

  // Breathing parameters (theme-tuned). The motion itself is now driven from JS
  // (see getPulseDriverConfig / pulseDriver.ts); only `op` is needed here to set
  // the frozen bloom's average alpha.
  const { op } = pulseParams('pulse-inner', theme, duration);
  const bloomBlur = 8;

  const b = brightness.toFixed(2);
  const s = saturation.toFixed(2);

  // Slow hue drift is driven into --beam-hue-<id> by the JS loop (capped fps),
  // so the breathing layers no longer repaint at the display refresh rate.
  const ringAnim = staticColors
    ? `filter: brightness(${b}) saturate(${s});`
    : `filter: hue-rotate(calc(var(--beam-hue-base, 0deg) + var(--beam-hue-${id}))) brightness(${b}) saturate(${s});`;
  // Bloom shares the SAME hue rotation as the ring so the wide glow and the tight
  // ring stay color-synced. Gradients keep frozen opacity; only hue-rotate varies.
  const bloomAnim = staticColors
    ? `filter: blur(${bloomBlur}px) brightness(${b}) saturate(${s});`
    : `filter: blur(${bloomBlur}px) hue-rotate(calc(var(--beam-hue-base, 0deg) + var(--beam-hue-${id}))) brightness(${b}) saturate(${s});`;

  const ringGradients = pulseRingGradients(colorVariant, id);
  const innerGradients = pulseInnerGradients(colorVariant, id, isDark);
  // Frozen at the breathing time-average (midpoint of the [1-op, 1] opacity range).
  const bloomGradients = pulseTableGradientsStatic(PULSE_INNER_BLOOM, colorVariant, 1 - op * 0.5);

  return `
${pulsePropertyRegs(id)}

[data-beam="${id}"] {
  position: relative;
  border-radius: ${borderRadius}px;
  overflow: hidden;
  isolation: isolate;
}

[data-beam="${id}"][data-active] {
${pulseWrapperAnimation(id, 'beam-fade-in', 0.6)}
}

[data-beam="${id}"][data-fading] {
${pulseWrapperAnimation(id, 'beam-fade-out', 0.5)}
}

[data-beam="${id}"][data-active]::after,
[data-beam="${id}"][data-fading]::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: ${borderRadius}px;
  padding: ${borderWidth}px;
  clip-path: inset(0 round ${borderRadius}px);
  background: ${ringGradients};
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
  pointer-events: none;
  z-index: 2;
  will-change: opacity, filter;
  opacity: calc(var(--beam-opacity-${id}) * ${sStroke} * var(--beam-stroke-opacity, 1) * var(--beam-strength, 1));
  ${ringAnim}
}

[data-beam="${id}"][data-active]::before,
[data-beam="${id}"][data-fading]::before {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: ${borderRadius}px;
  clip-path: inset(0 round ${borderRadius}px);
  background: ${innerGradients};
  -webkit-mask-image:
    linear-gradient(white, transparent 28px, transparent calc(100% - 28px), white),
    linear-gradient(to right, white, transparent 28px, transparent calc(100% - 28px), white);
  -webkit-mask-composite: source-over;
  mask-image:
    linear-gradient(white, transparent 28px, transparent calc(100% - 28px), white),
    linear-gradient(to right, white, transparent 28px, transparent calc(100% - 28px), white);
  mask-composite: add;
  pointer-events: none;
  z-index: 1;
  will-change: opacity, filter;
  opacity: calc(var(--beam-opacity-${id}) * ${sInner} * var(--beam-inner-opacity, 1) * var(--beam-strength, 1));
  ${ringAnim}
}

[data-beam="${id}"] [data-beam-bloom] {
  display: none;
  position: absolute;
  inset: 0;
  border-radius: ${borderRadius}px;
  clip-path: inset(0 round ${borderRadius}px);
  background: ${bloomGradients};
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
  padding: ${borderWidth}px;
  pointer-events: none;
  z-index: 3;
  will-change: opacity;
  opacity: 0;
}

[data-beam="${id}"][data-active] [data-beam-bloom],
[data-beam="${id}"][data-fading] [data-beam-bloom] {
  display: block;
  opacity: calc(var(--beam-opacity-${id}) * ${sBloom} * var(--beam-bloom-opacity, 1) * var(--beam-strength, 1));
  ${bloomAnim}
}

@keyframes beam-fade-in-${id} { to { --beam-opacity-${id}: 1; } }
@keyframes beam-fade-out-${id} { from { --beam-opacity-${id}: 1; } to { --beam-opacity-${id}: 0; } }
${pausedAnimationsRule(id)}

@media (prefers-reduced-motion: reduce) {
  [data-beam="${id}"][data-active],
  [data-beam="${id}"][data-fading],
  [data-beam="${id}"][data-active]::after,
  [data-beam="${id}"][data-fading]::after,
  [data-beam="${id}"][data-active]::before,
  [data-beam="${id}"][data-fading]::before,
  [data-beam="${id}"][data-active] [data-beam-bloom],
  [data-beam="${id}"][data-fading] [data-beam-bloom] {
    animation: none !important;
  }
}
`;
}

/**
 * Pulse Outside — outward-blooming breathing glow (port of v5 Card 5).
 * A crisp 1px colored stroke hugs the outer edge (::after), while the colorful
 * core (::before) and soft halo (bloom) radiate OUTWARD behind the element
 * (z-index:-1), so the glow spills outside and is never cropped.
 *
 * Requires the wrapped child to be opaque so the inner part is covered and only
 * the outward halo shows.
 */
function generatePulseOuterVariantCSS(options: GenerateStylesOptions): string {
  const {
    id, borderRadius, duration,
    strokeOpacity, innerOpacity, bloomOpacity,
    colorVariant, staticColors, brightness, saturation, hueRange, theme,
    hairlineOpacity = 0,
  } = options;

  const isDark = theme === 'dark';

  const monoMul = colorVariant === 'mono' ? 0.5 : 1.0;
  const sStroke = (strokeOpacity * monoMul).toFixed(2);
  const sInner = (innerOpacity * monoMul).toFixed(2);
  const sBloom = (bloomOpacity * monoMul).toFixed(2);

  // A constant 1px hairline frames the element. It is painted on the inner 1px
  // ring of the border-box (same place a standard `inset 0 0 0 1px` component
  // border sits) so the beam hairline/stroke align with the wrapped element's
  // own hairline instead of floating 1px outside it.
  const hairRGB = isDark ? '70, 70, 70' : '0, 0, 0';
  const hairOp = hairlineOpacity.toFixed(2);
  const hairlineLine = `linear-gradient(rgba(${hairRGB}, ${hairOp}), rgba(${hairRGB}, ${hairOp}))`;

  // Breathing parameters (theme-tuned). The motion is driven from JS now
  // (getPulseDriverConfig / pulseDriver.ts); only `op` is needed here for the
  // frozen bloom's average alpha.
  const { op } = pulseParams('pulse-outside', theme, duration);

  // Theme-dependent outward-glow constants (ported from v5 c6 defaults).
  const sw = 0.95; // glow width size
  const sh = 0.9; // glow height size (same in both themes)
  const glowBlur = isDark ? 3 : 6;
  const bloomBlur = isDark ? 22.5 : 15;

  const b = brightness.toFixed(2);
  const s = saturation.toFixed(2);

  // Slow hue drift is driven into --beam-hue-<id> by the JS loop (capped fps).
  const strokeAnim = staticColors
    ? `filter: brightness(${b}) saturate(${s});`
    : `filter: hue-rotate(calc(var(--beam-hue-base, 0deg) + var(--beam-hue-${id}))) brightness(${b}) saturate(${s});`;
  // Consumer hooks (--beam-core-blur / --beam-bloom-blur / --beam-glow-brightness /
  // --beam-glow-saturate) let integrators tune the glow WITHOUT overriding the whole
  // `filter` — replacing it externally would drop the hue-rotate term and desync the
  // glow colors from the stroke ring.
  const glowBright = `brightness(var(--beam-glow-brightness, ${b})) saturate(var(--beam-glow-saturate, ${s}))`;
  const coreAnim = staticColors
    ? `filter: blur(var(--beam-core-blur, ${glowBlur}px)) ${glowBright};`
    : `filter: blur(var(--beam-core-blur, ${glowBlur}px)) hue-rotate(calc(var(--beam-hue-base, 0deg) + var(--beam-hue-${id}))) ${glowBright};`;
  // Bloom (large halo) shares the SAME hue rotation as the core/stroke so the
  // wide glow and the tight glow stay in color sync (most visible on blue/green).
  // Its gradients keep frozen opacity, so only the cheap hue-rotate varies.
  const bloomAnim = staticColors
    ? `filter: blur(var(--beam-bloom-blur, ${bloomBlur}px)) ${glowBright};`
    : `filter: blur(var(--beam-bloom-blur, ${bloomBlur}px)) hue-rotate(calc(var(--beam-hue-base, 0deg) + var(--beam-hue-${id}))) ${glowBright};`;

  const strokeGradients = pulseTableGradients(PULSE_OUTER_CORE, colorVariant, id);
  const coreGradients = pulseTableGradients(PULSE_OUTER_CORE, colorVariant, id);
  // Frozen at the breathing time-average (midpoint of the [1-op, 1] opacity range).
  const bloomGradients = pulseTableGradientsStatic(PULSE_OUTER_BLOOM, colorVariant, 1 - op * 0.5);
  // Paint a static hairline in the SAME masked ring as the stroke glow so their
  // position and anti-aliasing always match exactly.
  const strokeBackground = hairlineOpacity > 0
    ? `${strokeGradients},
    ${hairlineLine}`
    : strokeGradients;

  return `
${pulsePropertyRegs(id)}

[data-beam="${id}"] {
  position: relative;
  border-radius: ${borderRadius}px;
  overflow: visible;
  isolation: isolate;
}

[data-beam="${id}"][data-active] {
${pulseWrapperAnimation(id, 'beam-fade-in', 0.6)}
}

[data-beam="${id}"][data-fading] {
${pulseWrapperAnimation(id, 'beam-fade-out', 0.5)}
}
${hairlineOpacity > 0 ? `
/* Idle hairline — painted above the (opaque) child in the inner 1px edge ring so
   it overlaps a standard inset component border exactly. */
[data-beam="${id}"]::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: ${borderRadius}px;
  padding: 1px;
  clip-path: inset(0 round ${borderRadius}px);
  background: ${hairlineLine};
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
  pointer-events: none;
  z-index: 2;
}
` : ''}
[data-beam="${id}"][data-active]::after,
[data-beam="${id}"][data-fading]::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: ${borderRadius}px;
  padding: 1px;
  clip-path: inset(0 round ${borderRadius}px);
  background: ${strokeBackground};
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
  pointer-events: none;
  z-index: 2;
  will-change: opacity, filter;
  opacity: calc(var(--beam-opacity-${id}) * ${sStroke} * var(--beam-stroke-opacity, 1) * var(--beam-strength, 1));
  ${strokeAnim}
}

[data-beam="${id}"][data-active]::before,
[data-beam="${id}"][data-fading]::before {
  content: "";
  position: absolute;
  inset: -10px;
  z-index: -1;
  border-radius: ${borderRadius + 10}px;
  background: ${coreGradients};
  transform: scale(${sw}, ${sh});
  pointer-events: none;
  will-change: opacity, filter;
  opacity: calc(var(--beam-opacity-${id}) * ${sInner} * var(--beam-inner-opacity, 1) * var(--beam-strength, 1));
  ${coreAnim}
}

[data-beam="${id}"] [data-beam-bloom] {
  display: none;
  position: absolute;
  inset: -30px;
  z-index: -1;
  border-radius: ${borderRadius + 30}px;
  background: ${bloomGradients};
  transform: scale(${sw}, ${sh});
  pointer-events: none;
  will-change: transform;
  opacity: 0;
}

[data-beam="${id}"][data-active] [data-beam-bloom],
[data-beam="${id}"][data-fading] [data-beam-bloom] {
  display: block;
  opacity: calc(var(--beam-opacity-${id}) * ${sBloom} * var(--beam-bloom-opacity, 1) * var(--beam-strength, 1));
  ${bloomAnim}
}

@keyframes beam-fade-in-${id} { to { --beam-opacity-${id}: 1; } }
@keyframes beam-fade-out-${id} { from { --beam-opacity-${id}: 1; } to { --beam-opacity-${id}: 0; } }
${pausedAnimationsRule(id)}

@media (prefers-reduced-motion: reduce) {
  [data-beam="${id}"][data-active],
  [data-beam="${id}"][data-fading],
  [data-beam="${id}"][data-active]::after,
  [data-beam="${id}"][data-fading]::after,
  [data-beam="${id}"][data-active]::before,
  [data-beam="${id}"][data-fading]::before,
  [data-beam="${id}"][data-active] [data-beam-bloom],
  [data-beam="${id}"][data-fading] [data-beam-bloom] {
    animation: none !important;
  }
}
`;
}
