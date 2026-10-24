import type { CircleAgentTurn } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import { ConversationType } from "@reintersect/database";
import { Schema } from "effect";

export const CircleRunAgentSchema = Schema.Literal(
  ConversationType.claudeCode,
  ConversationType.codex,
);

export type CircleRunAgent = typeof CircleRunAgentSchema.Type;

export type AgentWriteTurn = Pick<
  CircleAgentTurn,
  | "agentReplyId"
  | "decisionRunId"
  | "resultDecisionId"
  | "runConversationId"
  | "sourceReplyId"
  | "threadRootId"
> & { readonly postId: string; readonly trigger?: CircleAgentTurn["trigger"] };

export interface AgentWriteMember {
  readonly memberId: string;
  readonly userId: string;
  readonly orgId: string;
}

export interface PostAgentReplyOptions {
  readonly turn: AgentWriteTurn;
  readonly member: AgentWriteMember;
  readonly content: JSONContent;
  readonly excludedMentionIds?: ReadonlyArray<string>;
}

export interface StartCircleRunOptions {
  readonly turn: AgentWriteTurn;
  readonly member: AgentWriteMember;
  readonly brief: string;
  readonly agent: ConversationType;
}

export interface StartCircleDecisionOptions {
  readonly turn: AgentWriteTurn;
  readonly member: AgentWriteMember;
}

export interface ReactToSourceOptions {
  readonly turn: AgentWriteTurn;
  readonly member: AgentWriteMember;
  readonly key: string;
}

export type ChatWriteTurn = AgentWriteTurn & Pick<CircleAgentTurn, "chatConversationId">;

export interface StartCircleChatOptions {
  readonly turn: ChatWriteTurn;
  readonly member: AgentWriteMember;
  readonly threadRootId: string;
  readonly brief: string;
  readonly request: string;
  readonly answer: string;
}

export class AgentWriteAccessLostError extends Schema.TaggedError<AgentWriteAccessLostError>()(
  "AgentWriteAccessLostError",
  { postId: Schema.String, memberId: Schema.String },
) {}

export const AgentRunModelUnavailableReason = Schema.Literal(
  "no_model",
  "credentials_missing",
  "model_not_available",
  "reasoning_effort_unsupported",
);

export type AgentRunModelUnavailableReason = typeof AgentRunModelUnavailableReason.Type;

export class AgentRunModelUnavailableError extends Schema.TaggedError<AgentRunModelUnavailableError>()(
  "AgentRunModelUnavailableError",
  { memberId: Schema.String, reason: AgentRunModelUnavailableReason },
) {}

export const AgentRunAgentUnavailableReason = Schema.Literal(
  "not_enabled",
  "not_connected",
  "signed_out",
  "model_unavailable",
);

export type AgentRunAgentUnavailableReason = typeof AgentRunAgentUnavailableReason.Type;

export class AgentRunAgentUnavailableError extends Schema.TaggedError<AgentRunAgentUnavailableError>()(
  "AgentRunAgentUnavailableError",
  {
    memberId: Schema.String,
    agent: CircleRunAgentSchema,
    reason: AgentRunAgentUnavailableReason,
  },
) {}

export class PrivateReplyUndeliveredError extends Schema.TaggedError<PrivateReplyUndeliveredError>()(
  "PrivateReplyUndeliveredError",
  { turnId: Schema.String },
) {}

export class AgentDecisionRunMissingError extends Schema.TaggedError<AgentDecisionRunMissingError>()(
  "AgentDecisionRunMissingError",
  { postId: Schema.String },
) {}
