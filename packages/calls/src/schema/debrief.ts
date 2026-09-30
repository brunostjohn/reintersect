import { Schema } from "effect";
import { boundedText, CallSummaryCiteSchema, CallSummaryDateSchema } from "#schema/summary";

export const CALL_DEBRIEF_SCHEMA_VERSION = 1;

export const CALL_DEBRIEF_LIMITS = {
  ledeText: 400,
  ledeCites: 8,
  ledeSentences: 3,
  annotationText: 200,
  annotationCites: 4,
  annotations: 20,
  carriedText: 400,
  carried: 10,
} as const;

export const CALL_DEBRIEF_MEMORY_CITE_PREFIX = "mem_";

export const CallDebriefMemoryCiteSchema = Schema.String.pipe(Schema.pattern(/^mem_[A-Za-z0-9]+$/));

export const CallDebriefCiteSchema = Schema.Union(
  CallSummaryCiteSchema,
  CallDebriefMemoryCiteSchema,
);

const debriefCites = (maxItems: number) =>
  Schema.Array(CallDebriefCiteSchema).pipe(Schema.minItems(1), Schema.maxItems(maxItems));

export const CallDebriefItemTargetSchema = Schema.TaggedStruct("item", {
  topic: Schema.Int,
  item: Schema.Int,
});

export const CallDebriefNextStepTargetSchema = Schema.TaggedStruct("nextStep", {
  index: Schema.Int,
});

export const CallDebriefTargetSchema = Schema.Union(
  CallDebriefItemTargetSchema,
  CallDebriefNextStepTargetSchema,
);

export const CallDebriefAnnotationKindSchema = Schema.Literal(
  "changed",
  "contradicts",
  "consistency",
  "history",
);

export const CallDebriefAnnotationSchema = Schema.Struct({
  target: CallDebriefTargetSchema,
  kind: CallDebriefAnnotationKindSchema,
  text: boundedText(CALL_DEBRIEF_LIMITS.annotationText),
  cites: debriefCites(CALL_DEBRIEF_LIMITS.annotationCites),
});

export const CallDebriefLedeSchema = Schema.Struct({
  text: boundedText(CALL_DEBRIEF_LIMITS.ledeText),
  cites: debriefCites(CALL_DEBRIEF_LIMITS.ledeCites),
});

export const CallDebriefSideSchema = Schema.Literal("us", "them");

export const CallDebriefCarriedSchema = Schema.Struct({
  memoryId: Schema.String,
  side: CallDebriefSideSchema,
  text: boundedText(CALL_DEBRIEF_LIMITS.carriedText),
  due: Schema.NullOr(CallSummaryDateSchema),
  overdue: Schema.Boolean,
  source: Schema.Struct({ callId: Schema.NullOr(Schema.String), at: Schema.Date }),
});

export const CallDebriefSchema = Schema.Struct({
  schemaVersion: Schema.Literal(CALL_DEBRIEF_SCHEMA_VERSION),
  lede: Schema.NullOr(CallDebriefLedeSchema),
  annotations: Schema.Array(CallDebriefAnnotationSchema).pipe(
    Schema.maxItems(CALL_DEBRIEF_LIMITS.annotations),
  ),
  carried: Schema.Array(CallDebriefCarriedSchema).pipe(
    Schema.maxItems(CALL_DEBRIEF_LIMITS.carried),
  ),
});

export type CallDebriefCitation = typeof CallDebriefCiteSchema.Type;

export type CallDebriefTarget = typeof CallDebriefTargetSchema.Type;

export type CallDebriefAnnotationKind = typeof CallDebriefAnnotationKindSchema.Type;

export type CallDebriefAnnotation = typeof CallDebriefAnnotationSchema.Type;

export type CallDebriefLede = typeof CallDebriefLedeSchema.Type;

export type CallDebriefSide = typeof CallDebriefSideSchema.Type;

export type CallDebriefCarried = typeof CallDebriefCarriedSchema.Type;

export type CallDebrief = typeof CallDebriefSchema.Type;

export const isCallDebriefEmpty = ({ lede, annotations, carried }: CallDebrief) =>
  lede === null && annotations.length === 0 && carried.length === 0;
