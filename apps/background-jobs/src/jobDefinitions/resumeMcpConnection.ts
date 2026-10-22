import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ResumeMcpConnectionDefinition = defineJob({
  id: "resume-mcp-connection",
  payload: Schema.Struct({
    memberId: Schema.String,
    connectorId: Schema.String,
    conversationId: Schema.String,
    toolCallId: Schema.String,
    outcome: Schema.Literal("connected", "cancelled", "failed"),
    reason: Schema.optional(Schema.String),
  }),
});
