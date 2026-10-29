import { Duration, Schema } from "effect";

export const FIND_STORY_THREAD_JOB = "find-story-thread";

export const FindStoryThreadPayload = Schema.Struct({ storyId: Schema.String });

export const FIND_STORY_THREAD_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 10_000, jitter: 0.2 },
} as const;

export const STORY_THREAD_LOOKBACK = Duration.days(180);

export const STORY_THREAD_MAX_CANDIDATES = 80;

export const STORY_THREAD_MIN_COSINE = 0.4;

export const STORY_THREAD_MIN_UNITS = 2;

export const STORY_THREAD_SCORE_CHUNK = 500;

export const STORY_THREAD_PROMPT_VERSION = "thread-2026-10-28.2";

export const STORY_THREAD_TITLE_PROMPT_VERSION = "thread-title-2026-10-28.1";
