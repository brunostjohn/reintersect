import { Schema } from "effect";
import { ConversationCardSchema, StatusPhaseSchema, StatusSetSchema } from "./card.ts";
import { ChatMessageSchema } from "./message.ts";
import { IdSchema, ShortTextSchema } from "./primitives.ts";

export const STATUS_LABEL_MAX_LENGTH = 24;

export const StatusProposalInputSchema = Schema.Struct({
  conversations: Schema.NonEmptyArray(ConversationCardSchema),
  statusSet: StatusSetSchema,
});

export const StatusProposalOutputSchema = Schema.Struct({
  proposals: Schema.Array(
    Schema.Struct({
      label: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(STATUS_LABEL_MAX_LENGTH)),
      phase: StatusPhaseSchema,
      exampleConversationIds: Schema.Array(IdSchema).pipe(Schema.minItems(3)),
    }),
  ).pipe(Schema.maxItems(3)),
});

export const ConsolidateInputSchema = Schema.Struct({
  day: Schema.String.pipe(Schema.pattern(/^\d{4}-\d{2}-\d{2}$/)),
  messages: Schema.Array(ChatMessageSchema),
  assignments: Schema.Array(Schema.Struct({ messageId: IdSchema, conversationId: IdSchema })),
  cards: Schema.Array(ConversationCardSchema),
});

export const ConsolidateOutputSchema = Schema.Struct({
  merges: Schema.Array(
    Schema.Struct({
      conversationIds: Schema.Array(IdSchema).pipe(Schema.minItems(2)),
      intoId: IdSchema,
      reason: ShortTextSchema,
    }),
  ),
  splits: Schema.Array(
    Schema.Struct({
      conversationId: IdSchema,
      fromMessageId: IdSchema,
      titleHint: ShortTextSchema,
      reason: ShortTextSchema,
    }),
  ),
  renames: Schema.Array(
    Schema.Struct({ conversationId: IdSchema, title: ShortTextSchema, reason: ShortTextSchema }),
  ),
});

export type StatusProposalInput = typeof StatusProposalInputSchema.Type;
export type StatusProposalOutput = typeof StatusProposalOutputSchema.Type;
export type ConsolidateInput = typeof ConsolidateInputSchema.Type;
export type ConsolidateOutput = typeof ConsolidateOutputSchema.Type;
