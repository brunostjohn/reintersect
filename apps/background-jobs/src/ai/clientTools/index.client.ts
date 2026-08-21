import type { InferUITools } from "ai";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import {
  CreateConnectionOutput,
  connectionPurposeSentence,
  createConnection,
} from "#ai/clientTools/createConnection.client";
import { MultiChoiceOutput, multiChoice } from "#ai/clientTools/multiChoice.client";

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

export const clientToolCancellations = {
  createConnection: ({ toolkitSlug }) => ({ toolkitSlug, outcome: "cancelled" }),
  multiChoice: ({ questions }) => ({
    answers: questions.map(({ title }) => ({ question: title, selected: "skipped" })),
  }),
} satisfies {
  [K in ClientToolName]: (input: ClientTools[K]["input"]) => ClientTools[K]["output"];
};
