import { Schema } from "effect";

export const CODEX_IN_PROGRESS = "inProgress";

const NullableString = Schema.optional(Schema.NullOr(Schema.String));

const Strings = Schema.optionalWith(Schema.Array(Schema.String), { default: () => [] });

export const CommandAction = Schema.Struct({
  type: Schema.String,
  command: Schema.String,
  name: NullableString,
  path: NullableString,
  query: NullableString,
});

const AgentState = Schema.Struct({ status: Schema.String, message: NullableString });

export const CodexThreadItem = Schema.Union(
  Schema.Struct({
    type: Schema.Literal("userMessage"),
    id: Schema.String,
    content: Schema.Array(Schema.Unknown),
  }),
  Schema.Struct({ type: Schema.Literal("agentMessage"), id: Schema.String, text: Schema.String }),
  Schema.Struct({
    type: Schema.Literal("reasoning"),
    id: Schema.String,
    summary: Strings,
    content: Strings,
  }),
  Schema.Struct({
    type: Schema.Literal("commandExecution"),
    id: Schema.String,
    command: Schema.String,
    status: Schema.String,
    commandActions: Schema.optionalWith(Schema.Array(CommandAction), { default: () => [] }),
    aggregatedOutput: NullableString,
    exitCode: Schema.optional(Schema.NullOr(Schema.Number)),
  }),
  Schema.Struct({
    type: Schema.Literal("fileChange"),
    id: Schema.String,
    status: Schema.String,
    changes: Schema.Array(
      Schema.Struct({ path: Schema.String, kind: Schema.Struct({ type: Schema.String }) }),
    ),
  }),
  Schema.Struct({
    type: Schema.Literal("mcpToolCall"),
    id: Schema.String,
    server: Schema.String,
    tool: Schema.String,
    status: Schema.String,
    arguments: Schema.optional(Schema.Unknown),
    result: Schema.optional(
      Schema.NullOr(
        Schema.Struct({
          content: Schema.optional(Schema.Unknown),
          structuredContent: Schema.optional(Schema.Unknown),
        }),
      ),
    ),
    error: Schema.optional(Schema.NullOr(Schema.Struct({ message: Schema.String }))),
  }),
  Schema.Struct({
    type: Schema.Literal("dynamicToolCall"),
    id: Schema.String,
    tool: Schema.String,
    status: Schema.String,
    arguments: Schema.optional(Schema.Unknown),
    contentItems: Schema.optional(Schema.NullOr(Schema.Array(Schema.Unknown))),
    success: Schema.optional(Schema.NullOr(Schema.Boolean)),
  }),
  Schema.Struct({
    type: Schema.Literal("webSearch"),
    id: Schema.String,
    query: Schema.String,
    action: Schema.optional(Schema.Unknown),
    results: Schema.optional(Schema.Unknown),
  }),
  Schema.Struct({
    type: Schema.Literal("collabAgentToolCall"),
    id: Schema.String,
    tool: Schema.String,
    status: Schema.String,
    receiverThreadIds: Strings,
    prompt: NullableString,
    model: NullableString,
    reasoningEffort: NullableString,
    agentsStates: Schema.optionalWith(Schema.Record({ key: Schema.String, value: AgentState }), {
      default: () => ({}),
    }),
  }),
);

export type CodexThreadItem = typeof CodexThreadItem.Type;

export type CodexItemOf<Type extends CodexThreadItem["type"]> = Extract<
  CodexThreadItem,
  { type: Type }
>;
