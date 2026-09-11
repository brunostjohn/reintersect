import { cubicBezier } from "./entrance";

export const PERMALINK_RING_MS = 5000;
export const PERMALINK_RING_COLOUR = "#a48bfa";

const RING_STOPS: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.08, 1],
  [0.24, 0.55],
  [0.4, 1],
  [0.56, 0.55],
  [0.72, 1],
  [0.9, 0.25],
  [1, 0],
];

const easeInOut = (value: number) => cubicBezier(value, { x1: 0.42, y1: 0, x2: 0.58, y2: 1 });

export const permalinkRingAlphaAt = (msSinceLanding: number) => {
  if (!(msSinceLanding >= 0 && msSinceLanding <= PERMALINK_RING_MS)) return 0;

  const position = msSinceLanding / PERMALINK_RING_MS;
  const index = RING_STOPS.findLastIndex(([offset]) => position >= offset);
  const start = RING_STOPS[index];
  const end = RING_STOPS[index + 1];
  if (!end) return start[1];

  return start[1] + (end[1] - start[1]) * easeInOut((position - start[0]) / (end[0] - start[0]));
};

export const permalinkRingShadow = (alpha: number) =>
  `inset 0 0 0 2px color-mix(in srgb, ${PERMALINK_RING_COLOUR} ${alpha * 100}%, transparent)`;
