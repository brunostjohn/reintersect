import { Schema } from "effect";
import { ConversationCardSchema, ConversationEventSchema, StatusSetSchema } from "./card.ts";
import { ChatMessageSchema } from "./message.ts";
import { ConfidenceSchema, IdSchema, ShortTextSchema } from "./primitives.ts";

export const TITLE_MAX_LENGTH = 60;

export const LINE_MAX_LENGTH = 90;

export const TitleInputSchema = Schema.Struct({
  card: ConversationCardSchema,
  messages: Schema.NonEmptyArray(ChatMessageSchema),
});

export const TitleOutputSchema = Schema.Struct({
  title: Schema.String.pipe(
    Schema.nonEmptyString(),
    Schema.maxLength(TITLE_MAX_LENGTH),
    Schema.filter((value) => !value.trimEnd().endsWith(".") || "no trailing period"),
  ),
});

export const LineInputSchema = Schema.Struct({
  card: ConversationCardSchema,
  messages: Schema.NonEmptyArray(ChatMessageSchema),
  events: Schema.Array(ConversationEventSchema),
});

export const LineOutputSchema = Schema.Struct({
  line: Schema.String.pipe(Schema.nonEmptyString(), Schema.maxLength(LINE_MAX_LENGTH)),
});

export const StatusInputSchema = Schema.Struct({
  card: ConversationCardSchema,
  messages: Schema.NonEmptyArray(ChatMessageSchema),
  events: Schema.Array(ConversationEventSchema),
  statusSet: StatusSetSchema,
});

export const StatusOutputSchema = Schema.Struct({
  statusId: IdSchema,
  waitingOn: Schema.Array(IdSchema),
  waitingOnRoom: Schema.Boolean,
  evidenceMessageIds: Schema.Array(IdSchema),
  confidence: ConfidenceSchema,
});

export const SettledInputSchema = Schema.Struct({
  card: ConversationCardSchema,
  messages: Schema.NonEmptyArray(ChatMessageSchema),
});

export const SettledOutputSchema = Schema.Struct({
  agreed: Schema.Boolean,
  statement: ShortTextSchema,
  evidenceMessageIds: Schema.Array(IdSchema),
  confidence: ConfidenceSchema,
});

export type TitleInput = typeof TitleInputSchema.Type;
export type TitleOutput = typeof TitleOutputSchema.Type;
export type LineInput = typeof LineInputSchema.Type;
export type LineOutput = typeof LineOutputSchema.Type;
export type StatusInput = typeof StatusInputSchema.Type;
export type StatusOutput = typeof StatusOutputSchema.Type;
export type SettledInput = typeof SettledInputSchema.Type;
export type SettledOutput = typeof SettledOutputSchema.Type;
