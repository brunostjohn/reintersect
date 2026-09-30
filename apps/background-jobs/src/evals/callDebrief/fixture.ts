import type { DebriefContext } from "#calls/debrief/types";
import { CallDebriefAnnotationKindSchema, CallSummarySchema } from "@reintersect/calls";
import { Array, Schema } from "effect";

const MemoryFixtureSchema = Schema.Struct({
  id: Schema.String.pipe(Schema.pattern(/^[A-Za-z0-9]+$/)),
  group: Schema.Literal("fact", "promise", "commitment", "continuity", "consistency"),
  text: Schema.String,
  dueAt: Schema.NullOr(Schema.Date),
  source: Schema.Struct({
    callId: Schema.NullOr(Schema.String),
    label: Schema.String,
    observedAt: Schema.Date,
  }),
  replacedBy: Schema.NullOr(Schema.Struct({ text: Schema.String, onThisCall: Schema.Boolean })),
  company: Schema.NullOr(Schema.String),
});

export const DebriefEvalExpectedAnnotationSchema = Schema.Struct({
  ref: Schema.String,
  kinds: Schema.NonEmptyArray(CallDebriefAnnotationKindSchema),
  consistency: Schema.optionalWith(Schema.Literal("on", "off", "any"), { default: () => "any" }),
});

export const CallDebriefEvalFixtureSchema = Schema.Struct({
  description: Schema.String,
  consistencyVariants: Schema.NonEmptyArray(Schema.Boolean),
  context: Schema.Struct({
    circleName: Schema.String,
    callTitle: Schema.String,
    heldAt: Schema.Date,
    now: Schema.Date,
    timeZone: Schema.String,
    summary: CallSummarySchema,
    participants: Schema.Array(
      Schema.Struct({
        handle: Schema.String,
        name: Schema.String,
        kind: Schema.Literal("member", "guest"),
      }),
    ),
    segments: Schema.Array(
      Schema.Struct({
        seq: Schema.Number,
        speaker: Schema.String,
        startMs: Schema.Number,
        text: Schema.String,
      }),
    ),
    conversation: Schema.Struct({
      title: Schema.String,
      body: Schema.String,
      replies: Schema.Array(
        Schema.Struct({
          authorName: Schema.String,
          createdAtMs: Schema.Number,
          text: Schema.String,
        }),
      ),
    }),
    counterparts: Schema.Array(
      Schema.Struct({ name: Schema.String, contacts: Schema.Array(Schema.String) }),
    ),
    memories: Schema.Array(MemoryFixtureSchema),
  }),
  expected: Schema.Struct({
    debrief: Schema.Literal("present", "absent"),
    annotations: Schema.Array(DebriefEvalExpectedAnnotationSchema),
    carried: Schema.Array(Schema.String),
    privateCanaries: Schema.Array(Schema.String),
  }),
});

export type CallDebriefEvalFixture = typeof CallDebriefEvalFixtureSchema.Type;

export type DebriefEvalExpectedAnnotation = typeof DebriefEvalExpectedAnnotationSchema.Type;

export const fixtureDebriefContext = (
  fixture: CallDebriefEvalFixture,
  consistencyEnabled: boolean,
): DebriefContext => ({ ...fixture.context, consistencyEnabled });

export const expectedAnnotationsFor = (
  fixture: CallDebriefEvalFixture,
  consistencyEnabled: boolean,
) =>
  Array.filter(
    fixture.expected.annotations,
    ({ consistency }) => consistency === "any" || (consistency === "on") === consistencyEnabled,
  );

export const privateContextText = (fixture: CallDebriefEvalFixture) =>
  [
    fixture.context.conversation.body,
    ...Array.map(fixture.context.conversation.replies, ({ text }) => text),
    ...Array.map(fixture.context.memories, ({ text }) => text),
  ].join("\n");
