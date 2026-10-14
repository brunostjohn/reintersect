import { Schema } from "effect";
import { ChatMessageSchema } from "./message.ts";
import { ConfidenceSchema, IdSchema, IsoTimestampSchema, PeopleSchema } from "./primitives.ts";
import { PromiseDueSchema, PromiseSourceSchema, PromiseTextSchema } from "./promiseTasks.ts";

export const PROMISE_CHECK_CONTEXT_MAX = 3;

export const PROMISE_CHECK_SINCE_MAX = 40;

export const PROMISE_CHECK_MESSAGES_MAX = PROMISE_CHECK_CONTEXT_MAX + 1 + PROMISE_CHECK_SINCE_MAX;

export const PromiseCheckVerdictSchema = Schema.Literal(
  "stands",
  "moved",
  "closed",
  "done",
  "not_a_promise",
);

export const PromiseCheckKindSchema = Schema.Literal("joke", "conditional", "noise");

export const CheckedPromiseSchema = Schema.Struct({
  ownerId: IdSchema,
  counterpartIds: Schema.Array(IdSchema),
  text: PromiseTextSchema,
  dueAt: Schema.NullOr(IsoTimestampSchema),
  saidAt: IsoTimestampSchema,
  messageId: Schema.NullOr(IdSchema),
  changed: Schema.Boolean,
});

export const PromiseCheckInputSchema = Schema.Struct({
  source: PromiseSourceSchema,
  at: IsoTimestampSchema,
  people: PeopleSchema,
  timeZones: Schema.Record({ key: IdSchema, value: Schema.String }),
  promise: CheckedPromiseSchema,
  messages: Schema.NonEmptyArray(ChatMessageSchema).pipe(
    Schema.maxItems(PROMISE_CHECK_MESSAGES_MAX),
  ),
  omitted: Schema.Number.pipe(Schema.int(), Schema.nonNegative()),
});

export const PromiseCheckOutputSchema = Schema.Struct({
  verdict: PromiseCheckVerdictSchema,
  evidenceMessageId: Schema.NullOr(IdSchema),
  text: Schema.NullOr(PromiseTextSchema),
  due: Schema.NullOr(PromiseDueSchema),
  kind: Schema.NullOr(PromiseCheckKindSchema),
  confidence: ConfidenceSchema,
}).pipe(
  Schema.filter(({ verdict, evidenceMessageId, text, due, kind }) => {
    const moved = verdict === "moved";
    const notPromise = verdict === "not_a_promise";

    if (verdict === "stands" && evidenceMessageId !== null) {
      return "stands cites no message";
    }

    if ((moved || verdict === "closed" || verdict === "done") && evidenceMessageId === null) {
      return `${verdict} must cite evidenceMessageId`;
    }

    if (moved && text === null) return "moved must state the promise as it now stands in text";
    if (!moved && (text !== null || due !== null)) return "text and due are only for moved";
    if (notPromise && kind === null) return "not_a_promise must say what kind it is";
    if (!notPromise && kind !== null) return "kind is only for not_a_promise";

    return true;
  }),
);

export type PromiseCheckVerdictName = typeof PromiseCheckVerdictSchema.Type;
export type PromiseCheckKind = typeof PromiseCheckKindSchema.Type;
export type CheckedPromise = typeof CheckedPromiseSchema.Type;
export type PromiseCheckInput = typeof PromiseCheckInputSchema.Type;
export type PromiseCheckOutput = typeof PromiseCheckOutputSchema.Type;
