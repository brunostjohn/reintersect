import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ConsolidateAgentMemoryPayload = Schema.Struct({
  organizationId: Schema.optional(Schema.String),
});
export type ConsolidateAgentMemoryPayload = typeof ConsolidateAgentMemoryPayload.Type;

export const ConsolidateAgentMemoryDefinition = defineJob({
  id: "consolidate-agent-memory",
  payload: ConsolidateAgentMemoryPayload,
  concurrency: 1,
});
