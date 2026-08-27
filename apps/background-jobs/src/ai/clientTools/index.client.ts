import type { InferUITools } from "ai";
import {
  agentClientToolCancellations,
  CreateConnectionOutput,
  Cuid2Schema,
  MultiChoiceOutput,
} from "@reintersect/effect/schema";
import { Schema } from "effect";
import {
  connectionPurposeSentence,
  createConnection,
} from "#ai/clientTools/createConnection.client";
import { multiChoice } from "#ai/clientTools/multiChoice.client";

export { connectionPurposeSentence, createConnection, multiChoice };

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
    output: CreateConnectionOutput,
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
} = agentClientToolCancellations;
