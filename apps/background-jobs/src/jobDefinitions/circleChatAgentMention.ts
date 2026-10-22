import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const AgentMentionPayload = Schema.Struct({
  teamId: Schema.String,
  messageId: Schema.String,
  triggeredByMemberId: Schema.String,
  reason: Schema.Literal("mention", "inlineReply"),
});

export type AgentMentionPayload = typeof AgentMentionPayload.Type;

export const CircleChatAgentMentionDefinition = defineJob({
  id: "circle-chat-agent-mention",
  payload: AgentMentionPayload,
});
