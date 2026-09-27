/** biome-ignore-all lint/suspicious/noBitwiseOperators: mulberry32 is defined in terms of them */

import type { VideoMarker } from "./types.ts";
import { Array, Order } from "effect";

export interface BurstStep {
  firedIds: ReadonlySet<string>;
  previousTimeMs: number;
}

export interface BurstStepResult {
  fired: ReadonlyArray<VideoMarker>;
  next: BurstStep;
}

interface AdvanceBurstsOptions {
  markers: ReadonlyArray<VideoMarker>;
  step: BurstStep;
  currentTimeMs: number;
  playing: boolean;
}

export interface BurstVariation {
  durationMs: number;
  startXPx: number;
  amplitudePx: number;
  phaseMs: number;
  tiltDeg: number;
  sizePx: number;
}

export const SEEK_JUMP_MS = 2000;
export const BURST_STAGGER_MIN_MS = 60;
export const BURST_STAGGER_MAX_MS = 140;

const MULBERRY_INCREMENT = 0x6d_2b_79_f5;
const UINT32_RANGE = 4_294_967_296;

const byTimeThenId = Order.combine(
  Order.mapInput(Order.number, (marker: VideoMarker) => marker.timeMs),
  Order.mapInput(Order.string, (marker: VideoMarker) => marker.id),
);

export const advanceBursts = ({ markers, step, currentTimeMs, playing }: AdvanceBurstsOptions) => {
  const { firedIds, previousTimeMs } = step;

  if (currentTimeMs < previousTimeMs) {
    const rewound = new Set(
      Array.map(
        Array.filter(markers, (marker) => marker.timeMs > currentTimeMs),
        (marker) => marker.id,
      ),
    );

    return {
      fired: [],
      next: {
        firedIds: new Set(Array.filter([...firedIds], (id) => !rewound.has(id))),
        previousTimeMs: currentTimeMs,
      },
    } satisfies BurstStepResult;
  }

  const crossed = Array.sort(
    Array.filter(
      markers,
      (marker) =>
        previousTimeMs < marker.timeMs &&
        marker.timeMs <= currentTimeMs &&
        !firedIds.has(marker.id),
    ),
    byTimeThenId,
  );

  const next = {
    firedIds: new Set([...firedIds, ...Array.map(crossed, (marker) => marker.id)]),
    previousTimeMs: currentTimeMs,
  };

  const seeked = currentTimeMs - previousTimeMs > SEEK_JUMP_MS;

  return {
    fired: playing && !seeked ? crossed : [],
    next,
  } satisfies BurstStepResult;
};

const mulberry32 = (seed: number) => {
  const state = { value: seed >>> 0 };

  return () => {
    state.value = (state.value + MULBERRY_INCREMENT) | 0;
    const mixed = Math.imul(state.value ^ (state.value >>> 15), 1 | state.value);
    const spread = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;

    return ((spread ^ (spread >>> 14)) >>> 0) / UINT32_RANGE;
  };
};

export const burstVariation = (seed: number): BurstVariation => {
  const next = mulberry32(seed);
  const between = (min: number, max: number) => min + next() * (max - min);
  const durationMs = Math.round(between(1700, 2300));

  return {
    durationMs,
    startXPx: Math.round(between(-14, 14)),
    amplitudePx: Math.round(between(5, 12)),
    phaseMs: Math.round(between(0, durationMs / 3)),
    tiltDeg: Math.round(between(-12, 12)),
    sizePx: Math.round(between(24, 30)),
  };
};

export const burstDelayMs = (index: number, seed: number) =>
  Math.round(
    index * BURST_STAGGER_MIN_MS +
      mulberry32(seed)() * (BURST_STAGGER_MAX_MS - BURST_STAGGER_MIN_MS),
  );
