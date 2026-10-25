import type { SceneBeat } from "$lib/components/scenes/types";
import { clamp01 } from "./timeline";

interface SettledElapsedOptions {
  beats: readonly SceneBeat[];
  index: number;
  durationMs: number;
}

interface BeatFillsOptions {
  beats: readonly SceneBeat[];
  elapsedMs: number;
  durationMs: number;
  settledIndex: number | null;
}

export const beatIndexAt = (beats: readonly SceneBeat[], elapsedMs: number) =>
  Math.max(
    0,
    beats.findLastIndex((beat) => beat.at <= elapsedMs),
  );

export const settledElapsedAt = ({ beats, index, durationMs }: SettledElapsedOptions) => {
  const beat = beats[index];
  if (!beat || index >= beats.length - 1) return durationMs;

  const nextAt = beats[index + 1]?.at ?? durationMs;
  return beat.settledAt ?? Math.max(beat.at, nextAt - 1);
};

export const beatFills = ({ beats, elapsedMs, durationMs, settledIndex }: BeatFillsOptions) =>
  beats.map((beat, index) => {
    if (settledIndex !== null) return Number(index <= settledIndex);

    const start = index === 0 ? 0 : beat.at;
    const end = beats[index + 1]?.at ?? durationMs;
    return clamp01((elapsedMs - start) / Math.max(1, end - start));
  });
