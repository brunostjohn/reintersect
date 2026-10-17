/** biome-ignore-all lint/suspicious/noBitwiseOperators: mulberry32 is defined in terms of them */

import type { VideoMarker } from "./videoMarkers";
import { Array, Order } from "effect";

export interface BurstStep {
  readonly firedIds: ReadonlySet<string>;
  readonly previousTimeMs: number;
}

interface AdvanceBurstsOptions<M extends VideoMarker> {
  readonly markers: ReadonlyArray<M>;
  readonly step: BurstStep;
  readonly currentTimeMs: number;
  readonly playing: boolean;
}

export const SEEK_JUMP_MS = 2000;

const BURST_STAGGER_MIN_MS = 60;
const BURST_STAGGER_MAX_MS = 140;
const MULBERRY_INCREMENT = 0x6d_2b_79_f5;
const UINT32_RANGE = 4_294_967_296;

const byTimeThenId = Order.combine(
  Order.mapInput(Order.number, (marker: VideoMarker) => marker.timeMs),
  Order.mapInput(Order.string, (marker: VideoMarker) => marker.id),
);

export const advanceBursts = <M extends VideoMarker>({
  markers,
  step,
  currentTimeMs,
  playing,
}: AdvanceBurstsOptions<M>) => {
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
    };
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
  const seeked = currentTimeMs - previousTimeMs > SEEK_JUMP_MS;

  return {
    fired: playing && !seeked ? crossed : [],
    next: {
      firedIds: new Set([...firedIds, ...Array.map(crossed, (marker) => marker.id)]),
      previousTimeMs: currentTimeMs,
    },
  };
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

export const burstVariation = (seed: number) => {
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
