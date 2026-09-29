import { Either, Schema } from "effect";

export const AGENT_BLOCK = "agentBlock";

export const AGENT_BLOCK_RUN_TEXT = "Started a run";
export const AGENT_BLOCK_DECISION_TEXT = "Drafting a decision";
export const AGENT_BLOCK_CHAT_TEXT = "Chat started by Reintersect";

export const AgentBlockKindSchema = Schema.Literal("run", "decision", "chat");

const AgentRunBlockAttrsSchema = Schema.Struct({
  kind: Schema.Literal("run"),
  id: Schema.NonEmptyTrimmedString,
});

const AgentDecisionBlockAttrsSchema = Schema.Struct({
  kind: Schema.Literal("decision"),
  id: Schema.NonEmptyTrimmedString,
});

const AgentChatBlockAttrsSchema = Schema.Struct({
  kind: Schema.Literal("chat"),
  id: Schema.NonEmptyTrimmedString,
});

export const AgentBlockAttrsSchema = Schema.Union(
  AgentRunBlockAttrsSchema,
  AgentDecisionBlockAttrsSchema,
  AgentChatBlockAttrsSchema,
);

export type AgentBlockKind = typeof AgentBlockKindSchema.Type;
export type AgentBlockAttrs = typeof AgentBlockAttrsSchema.Type;

export const decodeAgentBlockAttrs = Schema.decodeUnknownEither(AgentBlockAttrsSchema);

const AGENT_BLOCK_TEXT = {
  run: AGENT_BLOCK_RUN_TEXT,
  decision: AGENT_BLOCK_DECISION_TEXT,
  chat: AGENT_BLOCK_CHAT_TEXT,
} satisfies Record<AgentBlockKind, string>;

export const agentBlockText = (attrs: unknown) =>
  Either.match(decodeAgentBlockAttrs(attrs), {
    onLeft: () => "",
    onRight: ({ kind }) => AGENT_BLOCK_TEXT[kind],
  });
