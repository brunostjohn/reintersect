type BezierPoints = readonly [number, number, number, number];

type Span = readonly [number, number];

const BISECTION_STEPS = 24;

const MATERIALISE_FROM_SCALE = 0.94;

const MATERIALISE_BLUR_PX = 4;

const ARRIVAL_OPEN_END = 0.45;

const ARRIVAL_RISE_PX = 8;

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

export const lerp = ([from, to]: Span, progress: number) => from + (to - from) * progress;

export const segment = (progress: number, [start, end]: Span) =>
  clamp01((progress - start) / (end - start));

const bezierAxis = (first: number, second: number) => (t: number) =>
  3 * (1 - t) ** 2 * t * first + 3 * (1 - t) * t ** 2 * second + t ** 3;

export const cubicBezier = ([x1, y1, x2, y2]: BezierPoints) => {
  const curveX = bezierAxis(x1, x2);
  const curveY = bezierAxis(y1, y2);

  return (progress: number) => {
    const x = clamp01(progress);
    const [low, high] = Array.from({ length: BISECTION_STEPS }).reduce<Span>(
      ([lower, upper]) => {
        const middle = (lower + upper) / 2;

        return curveX(middle) < x ? [middle, upper] : [lower, middle];
      },
      [0, 1],
    );

    return curveY((low + high) / 2);
  };
};

export const EASE_OUT = cubicBezier([0.23, 1, 0.32, 1]);

const EASE_IN_OUT = cubicBezier([0.42, 0, 0.58, 1]);

export const NAVIGATION_PULSE_MS = 2400;

const NAVIGATION_PULSE_STOPS: readonly Span[] = [
  [0, 0],
  [0.18, 1],
  [0.36, 0.35],
  [0.54, 1],
  [0.72, 0.35],
  [0.86, 0.7],
  [1, 0],
];

export const navigationPulse = (elapsedMs: number) => {
  const at = elapsedMs / NAVIGATION_PULSE_MS;

  if (at <= 0 || at >= 1) return 0;

  const next = NAVIGATION_PULSE_STOPS.findIndex(([stop]) => stop >= at);
  const [fromAt, from] = NAVIGATION_PULSE_STOPS[next - 1] ?? [0, 0];
  const [toAt, to] = NAVIGATION_PULSE_STOPS[next] ?? [1, 0];

  return lerp([from, to], EASE_IN_OUT(segment(at, [fromAt, toAt])));
};

export const materialiseStyle = (progress: number) => {
  const eased = EASE_OUT(progress);
  const scale = lerp([MATERIALISE_FROM_SCALE, 1], eased);

  return `opacity: ${eased}; filter: blur(${(1 - eased) * MATERIALISE_BLUR_PX}px); transform: scale(${scale});`;
};

export const revealRows = (progress: number) => `${clamp01(progress)}fr`;

const settledEase = (progress: number) => (progress >= 1 ? 1 : EASE_OUT(progress));

export const arrivalOpen = (progress: number) =>
  settledEase(segment(progress, [0, ARRIVAL_OPEN_END]));

export const arrivalStyle = (progress: number) => {
  const shown = settledEase(segment(progress, [ARRIVAL_OPEN_END, 1]));

  if (shown >= 1) return undefined;

  return `opacity: ${shown}; filter: blur(${(1 - shown) * MATERIALISE_BLUR_PX}px); transform: translateY(${lerp([ARRIVAL_RISE_PX, 0], shown)}px);`;
};
