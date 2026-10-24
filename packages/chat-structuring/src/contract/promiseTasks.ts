import { Schema } from "effect";
import { ChatMessageSchema } from "./message.ts";
import { ConfidenceSchema, IdSchema, IsoTimestampSchema, PeopleSchema } from "./primitives.ts";

export const PROMISE_TARGETS_MAX = 8;

export const PROMISE_OPEN_MAX = 12;

export const PROMISE_CONTEXT_MAX = 12;

export const PROMISE_TEXT_MAX_LENGTH = 200;

export const PromiseTextSchema = Schema.String.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(PROMISE_TEXT_MAX_LENGTH),
);

export const PromiseSourceSchema = Schema.Literal("dm", "circleChat", "call");

export const LocalDateSchema = Schema.String.pipe(Schema.pattern(/^\d{4}-\d{2}-\d{2}$/));

export const LocalTimeSchema = Schema.String.pipe(Schema.pattern(/^([01]\d|2[0-3]):[0-5]\d$/));

export const PromiseDueSchema = Schema.Struct({
  date: LocalDateSchema,
  time: Schema.NullOr(LocalTimeSchema),
});

export const PromiseAliasSchema = Schema.String.pipe(Schema.pattern(/^P[1-9]\d?$/));

export const PromiseKeySchema = Schema.String.pipe(Schema.pattern(/^N[1-9]\d?$/));

export const PromiseRefSchema = Schema.Union(PromiseAliasSchema, PromiseKeySchema);

export const OpenPromiseSchema = Schema.Struct({
  alias: PromiseAliasSchema,
  ownerId: IdSchema,
  counterpartIds: Schema.Array(IdSchema),
  text: PromiseTextSchema,
  dueAt: Schema.NullOr(IsoTimestampSchema),
  saidAt: IsoTimestampSchema,
});

export const PromiseTargetSchema = Schema.Struct({
  message: ChatMessageSchema,
  context: Schema.Array(ChatMessageSchema).pipe(Schema.maxItems(PROMISE_CONTEXT_MAX)),
  canChange: Schema.Array(PromiseAliasSchema),
  canRelease: Schema.Array(PromiseAliasSchema),
});

export const PromiseInputSchema = Schema.Struct({
  source: PromiseSourceSchema,
  at: IsoTimestampSchema,
  people: PeopleSchema,
  timeZones: Schema.Record({ key: IdSchema, value: Schema.String }),
  targets: Schema.NonEmptyArray(PromiseTargetSchema).pipe(Schema.maxItems(PROMISE_TARGETS_MAX)),
  openPromises: Schema.Array(OpenPromiseSchema).pipe(Schema.maxItems(PROMISE_OPEN_MAX)),
});

export const PromiseFoundSchema = Schema.Struct({
  key: PromiseKeySchema,
  messageId: IdSchema,
  ownerId: IdSchema,
  counterpartIds: Schema.Array(IdSchema),
  text: PromiseTextSchema,
  due: Schema.NullOr(PromiseDueSchema),
  confidence: ConfidenceSchema,
  replaces: Schema.NullOr(PromiseRefSchema),
});

export const PromiseWithdrawnSchema = Schema.Struct({
  messageId: IdSchema,
  promise: PromiseRefSchema,
  confidence: ConfidenceSchema,
});

export const PromiseOutputSchema = Schema.Struct({
  promises: Schema.Array(PromiseFoundSchema),
  withdrawals: Schema.Array(PromiseWithdrawnSchema),
});

export type PromiseSource = typeof PromiseSourceSchema.Type;
export type PromiseDue = typeof PromiseDueSchema.Type;
export type OpenPromise = typeof OpenPromiseSchema.Type;
export type PromiseTarget = typeof PromiseTargetSchema.Type;
export type PromiseInput = typeof PromiseInputSchema.Type;
export type PromiseFound = typeof PromiseFoundSchema.Type;
export type PromiseWithdrawn = typeof PromiseWithdrawnSchema.Type;
export type PromiseOutput = typeof PromiseOutputSchema.Type;
