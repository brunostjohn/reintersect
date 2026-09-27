import type { VideoCue } from "./types.ts";
import { Array, Option } from "effect";

const ACTIVE_CUE_GAP_MS = 1500;

export const findActiveCue = (cues: ReadonlyArray<VideoCue>, timeMs: number) => {
  const lastStartedIndex = (low: number, high: number): number => {
    if (low > high) return high;

    const middle = Math.floor((low + high) / 2);

    return Array.unsafeGet(cues, middle).startMs <= timeMs
      ? lastStartedIndex(middle + 1, high)
      : lastStartedIndex(low, middle - 1);
  };

  return Array.get(cues, lastStartedIndex(0, cues.length - 1)).pipe(
    Option.filter((cue) => timeMs - cue.endMs <= ACTIVE_CUE_GAP_MS),
  );
};
