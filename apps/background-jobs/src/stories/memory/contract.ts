import { Schema } from "effect";

export const RECORD_STORY_MEMORY_JOB = "record-story-memory";

export const RecordStoryMemoryPayload = Schema.Struct({
  steerId: Schema.NonEmptyString,
  text: Schema.optional(Schema.String),
});

export const STORY_MEMORY_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
} as const;
