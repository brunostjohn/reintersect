import { Schema } from "effect";
import { ConversationCardSchema } from "./card.ts";
import { ChatMessageSchema } from "./message.ts";
import {
  ConfidenceSchema,
  IdSchema,
  IsoTimestampSchema,
  ShortTextSchema,
  TextSchema,
} from "./primitives.ts";

export const DecisionSnippetSchema = Schema.Struct({
  id: IdSchema,
  title: ShortTextSchema,
  statement: TextSchema,
  decidedAt: IsoTimestampSchema,
});

export const ReopensInputSchema = Schema.Struct({
  message: ChatMessageSchema,
  decisions: Schema.NonEmptyArray(DecisionSnippetSchema),
});

export const ReopensOutputSchema = Schema.Struct({
  relation: Schema.Literal("reopens", "contradicts", "consistent", "unrelated"),
  decisionId: IdSchema,
  evidence: ShortTextSchema,
});

export const SameTopicInputSchema = Schema.Struct({
  a: ConversationCardSchema,
  b: ConversationCardSchema,
});

export const SameTopicOutputSchema = Schema.Struct({
  relation: Schema.Literal("same", "related", "different"),
  confidence: ConfidenceSchema,
});

export type DecisionSnippet = typeof DecisionSnippetSchema.Type;
export type ReopensInput = typeof ReopensInputSchema.Type;
export type ReopensOutput = typeof ReopensOutputSchema.Type;
export type SameTopicInput = typeof SameTopicInputSchema.Type;
export type SameTopicOutput = typeof SameTopicOutputSchema.Type;
