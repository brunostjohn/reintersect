import type { StoryQuietStatus } from "./types.ts";
import { Array, Duration } from "effect";
import { STORY_OPEN_PHASES, STORY_QUIET_AFTER } from "./contract.ts";

export const storyQuietCutoff = (nowMs: number) =>
  new Date(nowMs - Duration.toMillis(STORY_QUIET_AFTER));

export const isQuietActivity = (at: Date, nowMs: number) =>
  at.getTime() <= storyQuietCutoff(nowMs).getTime();

export interface QuietSinceOptions {
  readonly phaseChangedAt: Date;
  readonly activityAt: Date;
  readonly nowMs: number;
}

export const quietSince = ({ phaseChangedAt, activityAt, nowMs }: QuietSinceOptions) =>
  new Date(
    Math.min(
      nowMs,
      Math.max(phaseChangedAt.getTime(), activityAt.getTime()) +
        Duration.toMillis(STORY_QUIET_AFTER),
    ),
  );

export interface GoesQuietOptions {
  readonly status: StoryQuietStatus;
  readonly coveredActivityAt: Date;
  readonly nowMs: number;
}

export const goesQuiet = ({ status, coveredActivityAt, nowMs }: GoesQuietOptions) => {
  const cutoffMs = storyQuietCutoff(nowMs).getTime();

  return (
    Array.contains(STORY_OPEN_PHASES, status.phase) &&
    status.phaseChangedAt.getTime() <= cutoffMs &&
    coveredActivityAt.getTime() <= cutoffMs
  );
};

export interface WakesUpOptions {
  readonly status: StoryQuietStatus;
  readonly coveredActivityAt: Date;
}

export const wakesUp = ({ status, coveredActivityAt }: WakesUpOptions) =>
  status.phase === "quiet" && coveredActivityAt.getTime() > status.phaseChangedAt.getTime();
