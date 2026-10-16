import type { InferUITools } from "ai";
import {
  agentClientToolCancellations,
  Cuid2Schema,
  MultiChoiceOutput,
} from "@reintersect/effect/schema";
import { Schema } from "effect";
import {
  type ConnectionTarget,
  CreateConnectionResult,
  cancelledConnection,
  connectionPurposeSentence,
  connectionTargetOf,
  createConnection,
  McpConnectionOutput,
} from "#ai/clientTools/createConnection.client";
import { multiChoice } from "#ai/clientTools/multiChoice.client";

export {
  type ConnectionTarget,
  CreateConnectionResult,
  connectionPurposeSentence,
  connectionTargetOf,
  createConnection,
  McpConnectionOutput,
  multiChoice,
};

export const clientTools = {
  createConnection,
  multiChoice,
} as const;

export type ClientTools = InferUITools<typeof clientTools>;

export type ClientToolName = keyof ClientTools;

export const ClientToolResultSchema = Schema.Union(
  Schema.Struct({
    messageId: Cuid2Schema,
    toolCallId: Schema.String,
    toolName: Schema.Literal("createConnection"),
    output: CreateConnectionResult,
  }),
  Schema.Struct({
    messageId: Cuid2Schema,
    toolCallId: Schema.String,
    toolName: Schema.Literal("multiChoice"),
    output: MultiChoiceOutput,
  }),
);

export type ClientToolResult = typeof ClientToolResultSchema.Type;

export const clientToolCancellations: {
  [K in ClientToolName]: (input: ClientTools[K]["input"]) => ClientTools[K]["output"];
} = { ...agentClientToolCancellations, createConnection: cancelledConnection };
