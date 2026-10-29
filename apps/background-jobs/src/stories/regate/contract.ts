import { Schema } from "effect";

export const REGATE_STORY_SOURCES_JOB = "regate-story-sources";

export const CHECK_STORY_SOURCE_GATES_JOB = "check-story-source-gates";

export const STORY_REGATE_SOURCE_KINDS = ["conversation", "call", "decision", "agentChat"] as const;

export const STORY_REGATE_REF_CHUNK = 200;

export const RegateScopeSchema = Schema.Union(
  Schema.TaggedStruct("circle", { teamId: Schema.NonEmptyString }),
  Schema.TaggedStruct("agentChat", { agentConversationId: Schema.NonEmptyString }),
  Schema.TaggedStruct("story", { storyId: Schema.NonEmptyString }),
);

export const RegateStorySourcesPayload = Schema.Struct({
  organizationId: Schema.NonEmptyString,
  scope: RegateScopeSchema,
  requestKey: Schema.NonEmptyString,
});

export const CheckStorySourceGatesPayload = Schema.Struct({});

export const STORY_REGATE_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 2000, jitter: 0.2 },
} as const;
