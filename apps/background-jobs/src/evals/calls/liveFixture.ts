import { CallMinuteItemKind } from "@reintersect/agent-memory/prompts";
import { Array, Schema } from "effect";
import { readJsonFixture, readNumberedFixtures } from "#evals/corpus";

const Handle = Schema.String.pipe(Schema.pattern(/^[mgw]\d+$/));

const nullableHandle = Schema.optionalWith(Schema.NullOr(Handle), { default: () => null });

const LivePersonSchema = Schema.Struct({
  handle: Handle,
  name: Schema.NonEmptyTrimmedString,
  status: Schema.Literal("here", "away", "absent"),
  guest: Schema.optionalWith(Schema.Boolean, { default: () => false }),
});

const LiveLineSchema = Schema.Struct({
  seq: Schema.NonNegativeInt,
  speaker: Handle,
  text: Schema.NonEmptyTrimmedString,
});

const LiveAgendaItemSchema = Schema.Struct({
  id: Schema.String.pipe(Schema.pattern(/^i\d+$/)),
  text: Schema.NonEmptyTrimmedString,
});

const LiveKnownItemSchema = Schema.Struct({
  kind: CallMinuteItemKind,
  text: Schema.NonEmptyTrimmedString,
  owner: nullableHandle,
  addressee: nullableHandle,
});

export const LiveExpectedItemSchema = Schema.Struct({
  kind: Schema.Union(CallMinuteItemKind, Schema.NonEmptyArray(CallMinuteItemKind)),
  owner: Schema.optional(Schema.NullOr(Handle)),
  addressee: Schema.optional(Handle),
  keywords: Schema.NonEmptyArray(Schema.NonEmptyTrimmedString),
  optional: Schema.optionalWith(Schema.Boolean, { default: () => false }),
});

export type LiveExpectedItem = typeof LiveExpectedItemSchema.Type;

export const CallLiveEvalFixtureSchema = Schema.Struct({
  description: Schema.NonEmptyTrimmedString,
  people: Schema.NonEmptyArray(LivePersonSchema),
  lines: Schema.NonEmptyArray(LiveLineSchema),
  agenda: Schema.optionalWith(Schema.Array(LiveAgendaItemSchema), { default: () => [] }),
  known: Schema.optionalWith(Schema.Array(LiveKnownItemSchema), { default: () => [] }),
  previousHeadline: Schema.optionalWith(Schema.NullOr(Schema.String), { default: () => null }),
  expected: Schema.Struct({
    items: Schema.Array(LiveExpectedItemSchema),
    covered: Schema.optionalWith(Schema.Array(Schema.String), { default: () => [] }),
    noNotes: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  }),
});

export type CallLiveEvalFixture = typeof CallLiveEvalFixtureSchema.Type;

export interface NamedCallLiveFixture {
  readonly name: string;
  readonly value: CallLiveEvalFixture;
}

export const expectedKinds = (item: LiveExpectedItem) => Array.ensure(item.kind);

export const readCallLiveFixtures = (directory: string) =>
  readNumberedFixtures(directory, (path) => readJsonFixture(path, CallLiveEvalFixtureSchema));
