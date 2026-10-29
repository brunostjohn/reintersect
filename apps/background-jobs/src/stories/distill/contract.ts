import { Duration, Schema } from "effect";

export const DISTILL_STORIES_JOB = "distill-stories";

export const DISTILL_STORY_JOB = "distill-story";

export const STORY_DISTILL_TRIGGERS = ["nightly", "steers"] as const;

export const DistillStoriesPayload = Schema.Struct({});

export const DistillStoryPayload = Schema.Struct({
  organizationId: Schema.String,
  storyId: Schema.String,
  trigger: Schema.Literal(...STORY_DISTILL_TRIGGERS),
  requestedAt: Schema.Number,
});

export const STORY_DISTILL_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 60_000, jitter: 0.2 },
} as const;

export const STORY_DISTILL_LOOKBACK = Duration.days(7);

export const STORY_DISTILL_OVER_BUDGET_LOOKBACK = Duration.days(2);

export const STORY_DISTILL_NIGHTLY_BUCKET = Duration.days(1);

export const STORY_DISTILL_STEER_THRESHOLD = 5;

export const STORY_DISTILL_STEER_BUCKET = Duration.minutes(30);

export const STORY_DISTILL_STEER_DELAY = Duration.minutes(10);

export const STORY_DISTILL_BUSY_DELAY = Duration.minutes(2);

export const STORY_DISTILL_MAX_STEERS = 40;

export const STORY_GUIDANCE_BACKOFF_BASE = Duration.hours(1);

export const STORY_GUIDANCE_BACKOFF_CAP = Duration.days(1);

export const STORY_GUIDANCE_BACKOFF_TTL = Duration.days(7);

export const STORY_NOW_REFRESH_MARK_TTL = Duration.days(14);

export const STORY_MONTH_ERA_AGE = Duration.days(30);

export const STORY_QUARTER_ERA_AGE = Duration.days(120);

export const STORY_NOW_STALE_AFTER = Duration.days(14);

export const STORY_ERA_MAX_CITES = 3;

export const STORY_MEMORY_FACT_MAX_WORDS = 30;
