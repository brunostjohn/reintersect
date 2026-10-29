import type { PlannedStoryCalls } from "#evals/stories/types";
import { Array, Number } from "effect";

export const CALL_OVERHEAD_SECONDS = 4;

export const OUTPUT_TOKENS_PER_SECOND = 50;

const SECONDS_PER_MINUTE = 60;

export const storyWallTimeSeconds = (
  planned: ReadonlyArray<PlannedStoryCalls>,
  concurrency: number,
) =>
  Number.sumAll(
    Array.map(
      planned,
      ({ calls, outputTokens }) =>
        calls * CALL_OVERHEAD_SECONDS + outputTokens / OUTPUT_TOKENS_PER_SECOND,
    ),
  ) / Math.max(1, concurrency);

export const storyWallTimeLine = (planned: ReadonlyArray<PlannedStoryCalls>, concurrency: number) =>
  `  wall time: about ${Math.ceil(storyWallTimeSeconds(planned, concurrency) / SECONDS_PER_MINUTE)} min at concurrency ${concurrency} (rough: ${CALL_OVERHEAD_SECONDS} s a call plus ${OUTPUT_TOKENS_PER_SECOND} output tokens a second; subscription rate limits can stretch it)`;
