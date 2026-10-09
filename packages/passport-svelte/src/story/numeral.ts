import { EASE_OUT } from "#render/map/curves.ts";
import { COUNT_FROM_MS, COUNT_MS, TERRITORY_BAR_AT_MS } from "./timing";

const RISE_MS = 380;

const RISE_PX = 6;

const BAR_GROW_MS = 900;

export interface CountUpOptions {
  readonly value: number;
  readonly elapsedMs: number;
  readonly reducedMotion: boolean;
}

export const countUp = ({ value, elapsedMs, reducedMotion }: CountUpOptions) =>
  reducedMotion ? value : Math.round(value * EASE_OUT((elapsedMs - COUNT_FROM_MS) / COUNT_MS));

export interface RiseOptions {
  readonly atMs: number;
  readonly elapsedMs: number;
  readonly reducedMotion: boolean;
}

export const riseAt = ({ atMs, elapsedMs, reducedMotion }: RiseOptions) => {
  const shown = reducedMotion ? 1 : EASE_OUT((elapsedMs - atMs) / RISE_MS);

  return { opacity: shown, offsetPx: (1 - shown) * RISE_PX };
};

export interface BarScaleOptions {
  readonly share: number;
  readonly elapsedMs: number;
  readonly reducedMotion: boolean;
}

export const barScale = ({ share, elapsedMs, reducedMotion }: BarScaleOptions) =>
  reducedMotion ? share : share * EASE_OUT((elapsedMs - TERRITORY_BAR_AT_MS) / BAR_GROW_MS);
