import { Schema } from "effect";
import { VideoMomentAttrsSchema } from "./attrs";

const CALL_QUOTE_MAX_SEGMENT_SPAN = 60;
const QUOTE_ANCHOR_EXACT_MAX_LENGTH = 2000;
const QUOTE_ANCHOR_CONTEXT_MAX_LENGTH = 32;
const CALL_SUMMARY_MEMORY_ID_MAX_LENGTH = 128;

const NonNegativeIntSchema = Schema.Int.pipe(Schema.nonNegative());
const PositiveIntSchema = Schema.Int.pipe(Schema.positive());

/** The text a {@link ReintersectQuoteSourceSchema} quote selects within its source. */
export const ReintersectQuoteAnchorSchema = Schema.Struct({
  exact: Schema.String.pipe(Schema.minLength(1), Schema.maxLength(QUOTE_ANCHOR_EXACT_MAX_LENGTH)),
  prefix: Schema.String.pipe(Schema.maxLength(QUOTE_ANCHOR_CONTEXT_MAX_LENGTH)),
  start: NonNegativeIntSchema,
  suffix: Schema.String.pipe(Schema.maxLength(QUOTE_ANCHOR_CONTEXT_MAX_LENGTH)),
});

/** The call-summary section a quote points at. */
const ReintersectCallSummaryTargetSchema = Schema.Union(
  Schema.TaggedStruct("overview", {}),
  Schema.TaggedStruct("item", { item: NonNegativeIntSchema, topic: NonNegativeIntSchema }),
  Schema.TaggedStruct("nextStep", { index: NonNegativeIntSchema }),
  Schema.TaggedStruct("debriefLede", {}),
  Schema.TaggedStruct("debriefAnnotation", { index: NonNegativeIntSchema }),
  Schema.TaggedStruct("debriefCarried", {
    memoryId: Schema.NonEmptyTrimmedString.pipe(
      Schema.maxLength(CALL_SUMMARY_MEMORY_ID_MAX_LENGTH),
    ),
  }),
);

const QuoteCallSourceSchema = Schema.Struct({
  fromSeq: NonNegativeIntSchema,
  id: Schema.NonEmptyString,
  kind: Schema.Literal("call"),
  postId: Schema.NonEmptyString,
  spokenAt: Schema.NullOr(PositiveIntSchema),
  startMs: NonNegativeIntSchema,
  toSeq: NonNegativeIntSchema,
}).pipe(
  Schema.filter(
    ({ fromSeq, toSeq }) => toSeq >= fromSeq && toSeq - fromSeq <= CALL_QUOTE_MAX_SEGMENT_SPAN,
    { message: () => `A call quote spans at most ${CALL_QUOTE_MAX_SEGMENT_SPAN} segments` },
  ),
);

/** Where a quote comes from: a post, reply, video moment, call, call message, or call summary. */
export const ReintersectQuoteSourceSchema = Schema.Union(
  Schema.Struct({ id: Schema.NonEmptyString, kind: Schema.Literal("post") }),
  Schema.Struct({ id: Schema.NonEmptyString, kind: Schema.Literal("reply") }),
  Schema.Struct({
    id: Schema.NonEmptyString,
    kind: Schema.Literal("video"),
    label: VideoMomentAttrsSchema.fields.label,
    timeMs: VideoMomentAttrsSchema.fields.timeMs,
  }),
  QuoteCallSourceSchema,
  Schema.Struct({
    authorName: Schema.NonEmptyString,
    callId: Schema.NonEmptyString,
    id: Schema.NonEmptyString,
    kind: Schema.Literal("callMessage"),
    postId: Schema.NonEmptyString,
    sentAt: PositiveIntSchema,
    teamSlug: Schema.NonEmptyString,
  }),
  Schema.Struct({
    id: Schema.NonEmptyString,
    kind: Schema.Literal("callSummary"),
    postId: Schema.NonEmptyString,
    target: ReintersectCallSummaryTargetSchema,
    teamSlug: Schema.NonEmptyString,
  }),
);

export const ReintersectQuoteAttrsSchema = Schema.Struct({
  anchor: ReintersectQuoteAnchorSchema,
  source: ReintersectQuoteSourceSchema,
});
