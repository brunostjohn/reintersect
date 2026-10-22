import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const MemoryBackfillCursorSchema = Schema.Struct({
  at: Schema.String,
  id: Schema.String,
});

export const MemoryBackfillProgressSchema = Schema.Struct({
  added: Schema.Number,
  conversations: Schema.Number,
  decisions: Schema.Number,
  droppedInvalid: Schema.Number,
  failed: Schema.Number,
  posts: Schema.Number,
  skippedDuplicate: Schema.Number,
  startedAtMs: Schema.Number,
  superseded: Schema.Number,
});

export const MemoryBackfillPayloadSchema = Schema.Struct({
  cursor: Schema.NullOr(MemoryBackfillCursorSchema),
  includePosts: Schema.Boolean,
  organizationId: Schema.String,
  phase: Schema.Literal("decisions", "conversations", "posts"),
  progress: MemoryBackfillProgressSchema,
  runId: Schema.String,
});

export type MemoryBackfillPayload = typeof MemoryBackfillPayloadSchema.Type;

export const BackfillAgentMemoryDefinition = defineJob({
  id: "backfill-agent-memory",
  payload: MemoryBackfillPayloadSchema,
  concurrency: 1,
});
