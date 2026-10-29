import type { QuietWindowTiming } from "#lib/jobs/quietWindow";
import { Duration, Schema } from "effect";

export const WRITE_STORY_BRIEF_JOB = "write-story-brief";

export const STORY_BRIEF_TRIGGERS = ["nightly", "phaseChanges", "created", "viewer"] as const;

export const WriteStoryBriefPayload = Schema.Struct({
  organizationId: Schema.optional(Schema.String),
  trigger: Schema.Literal(...STORY_BRIEF_TRIGGERS),
  memberId: Schema.optional(Schema.String),
  windowEndedAt: Schema.optional(Schema.Number),
  quietDeadlineAt: Schema.optional(Schema.Number),
});

export const STORY_BRIEF_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 60_000, jitter: 0.2 },
} as const;

export const STORY_BRIEF_PHASE_CHANGE_THRESHOLD = 3;

export const STORY_BRIEF_PHASE_WINDOW: QuietWindowTiming = {
  quietPeriod: Duration.minutes(30),
  maximumDuration: Duration.hours(2),
};

export const STORY_BRIEF_MIN_INTERVAL = Duration.hours(2);

export const STORY_BRIEF_PHASE_COUNT_TTL = Duration.days(1);

export const STORY_BRIEF_LOOKBACK = Duration.days(7);

export const STORY_BRIEF_STORY_LOOKBACK = Duration.days(30);

export const STORY_BRIEF_CREATED_DELAY = Duration.minutes(30);

export const STORY_BRIEF_FILL_FRESHNESS = Duration.days(1);

export const storyBriefWindowKey = (organizationId: string) => `story-brief:${organizationId}`;
