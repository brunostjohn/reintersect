/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { BurstStep } from "./reactionBursts";
import type { VideoMarker } from "./videoMarkers";
import { Array } from "effect";
import { advanceBursts, burstDelayMs, burstVariation, SEEK_JUMP_MS } from "./reactionBursts";

const STAGGER_MIN_MS = 60;
const STAGGER_MAX_MS = 140;

const marker = (id: string, timeMs: number): VideoMarker => ({
  id,
  emoji: "❤️",
  timeMs,
  own: false,
});

const start = (previousTimeMs: number, fired: ReadonlyArray<string> = []): BurstStep => ({
  firedIds: new Set(fired),
  previousTimeMs,
});

const ids = (markers: ReadonlyArray<VideoMarker>) => markers.map((item) => item.id);

describe("advanceBursts", () => {
  const markers = [marker("a", 1000), marker("b", 2000), marker("c", 3000)];

  it("fires a marker once when the playhead crosses it", () => {
    const first = advanceBursts({ markers, step: start(900), currentTimeMs: 1000, playing: true });

    expect(ids(first.fired)).toEqual(["a"]);
    expect(first.next.previousTimeMs).toBe(1000);
    expect([...first.next.firedIds]).toEqual(["a"]);

    const again = advanceBursts({
      markers,
      step: { ...first.next, previousTimeMs: 999 },
      currentTimeMs: 1100,
      playing: true,
    });

    expect(again.fired).toEqual([]);
  });

  it("does not fire a marker sitting exactly at the previous time", () => {
    expect(
      advanceBursts({ markers, step: start(1000), currentTimeMs: 1500, playing: true }).fired,
    ).toEqual([]);
  });

  it("fires several markers in one step, ordered by time then id", () => {
    const pile = [marker("z", 5000), marker("m", 5000), marker("k", 5400), marker("a", 5200)];
    const result = advanceBursts({
      markers: pile,
      step: start(4900),
      currentTimeMs: 5500,
      playing: true,
    });

    expect(ids(result.fired)).toEqual(["m", "z", "a", "k"]);
  });

  it("clears later markers on rewind so replays fire again", () => {
    const rewound = advanceBursts({
      markers,
      step: start(3500, ["a", "b", "c"]),
      currentTimeMs: 1500,
      playing: true,
    });

    expect(rewound.fired).toEqual([]);
    expect([...rewound.next.firedIds]).toEqual(["a"]);

    const replay = advanceBursts({
      markers,
      step: rewound.next,
      currentTimeMs: 2100,
      playing: true,
    });

    expect(ids(replay.fired)).toEqual(["b"]);
  });

  it("marks markers skipped by a forward seek as fired without firing them", () => {
    const result = advanceBursts({
      markers,
      step: start(0),
      currentTimeMs: SEEK_JUMP_MS + 1,
      playing: true,
    });

    expect(result.fired).toEqual([]);
    expect([...result.next.firedIds].sort()).toEqual(["a", "b"]);
  });

  it("marks crossed markers as fired without firing them while paused", () => {
    const result = advanceBursts({
      markers,
      step: start(900),
      currentTimeMs: 1100,
      playing: false,
    });

    expect(result.fired).toEqual([]);
    expect([...result.next.firedIds]).toEqual(["a"]);
  });

  it("returns a new step without mutating the previous one", () => {
    const step = start(900);
    const result = advanceBursts({ markers, step, currentTimeMs: 1100, playing: true });

    expect(result.next.firedIds).not.toBe(step.firedIds);
    expect([...step.firedIds]).toEqual([]);
    expect(step.previousTimeMs).toBe(900);
  });
});

describe("burstVariation", () => {
  it("returns the same variation for the same seed", () => {
    expect(burstVariation(42)).toEqual(burstVariation(42));
  });

  it("keeps every field inside the web's ranges", () => {
    Array.forEach(Array.range(0, 300), (seed) => {
      const variation = burstVariation(seed);

      expect(variation.durationMs).toBeGreaterThanOrEqual(1700);
      expect(variation.durationMs).toBeLessThanOrEqual(2300);
      expect(Math.abs(variation.startXPx)).toBeLessThanOrEqual(14);
      expect(variation.amplitudePx).toBeGreaterThanOrEqual(5);
      expect(variation.amplitudePx).toBeLessThanOrEqual(12);
      expect(variation.phaseMs).toBeLessThanOrEqual(variation.durationMs / 3);
      expect(Math.abs(variation.tiltDeg)).toBeLessThanOrEqual(12);
      expect(variation.sizePx).toBeGreaterThanOrEqual(24);
      expect(variation.sizePx).toBeLessThanOrEqual(30);
    });
  });
});

describe("burstDelayMs", () => {
  it("grows with the index and stays inside the stagger window", () => {
    Array.forEach(Array.range(0, 30), (seed) => {
      Array.forEach(Array.range(0, 8), (index) => {
        const delay = burstDelayMs(index, seed);

        expect(delay).toBeGreaterThanOrEqual(index * STAGGER_MIN_MS);
        expect(delay).toBeLessThanOrEqual(index * STAGGER_MIN_MS + STAGGER_MAX_MS - STAGGER_MIN_MS);
      });
    });
  });
});
