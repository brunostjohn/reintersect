import { Schema } from "effect";

export const NARROW_SOURCE_MEMORIES_JOB = "narrow-source-memories";

export const NarrowSourceKindSchema = Schema.Literal("circle", "agentChat");

export const NarrowSourceMemoriesPayload = Schema.Struct({
  organizationId: Schema.NonEmptyString,
  source: NarrowSourceKindSchema,
  id: Schema.NonEmptyString,
  after: Schema.optional(Schema.NonEmptyString),
});

export const SOURCE_MEMORY_NARROWING_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 2000, jitter: 0.2 },
} as const;

export const SOURCE_MEMORY_NARROWING_PAGE_SIZE = 100;

export const SOURCE_MEMORY_NARROWING_PAGES_PER_RUN = 20;
