import type { CircleAgentTurn } from "@reintersect/database/generatedClient";
import type { JSONContent } from "@tiptap/core";
import { Schema } from "effect";

export type AgentWriteTurn = Pick<
  CircleAgentTurn,
  | "agentReplyId"
  | "decisionRunId"
  | "postId"
  | "resultDecisionId"
  | "runConversationId"
  | "sourceReplyId"
  | "threadRootId"
>;

export interface AgentWriteMember {
  readonly memberId: string;
  readonly userId: string;
  readonly orgId: string;
}

export interface PostAgentReplyOptions {
  readonly turn: AgentWriteTurn;
  readonly member: AgentWriteMember;
  readonly content: JSONContent;
}

export interface StartCircleRunOptions {
  readonly turn: AgentWriteTurn;
  readonly member: AgentWriteMember;
  readonly brief: string;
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

export class AgentDecisionRunMissingError extends Schema.TaggedError<AgentDecisionRunMissingError>()(
  "AgentDecisionRunMissingError",
  { postId: Schema.String },
) {}
