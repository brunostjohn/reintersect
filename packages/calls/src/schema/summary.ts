import { DateTime, Option, pipe, Schema } from "effect";
import { CALL_SUMMARY_SCHEMA_VERSIONS } from "#versions";

export const CALL_SUMMARY_LIMITS = {
  headline: 120,
  overviewText: 600,
  overviewCites: 8,
  itemText: 400,
  itemCites: 6,
  pointDetails: 4,
  figureLabel: 60,
  figureValue: 200,
  topicTitle: 80,
  topicItems: 12,
  topics: 12,
  purposes: 3,
  counterpartName: 80,
  nextSteps: 15,
} as const;

export const isCalendarDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  pipe(
    DateTime.make(`${value}T00:00:00Z`),
    Option.exists((date) => DateTime.formatIsoDateUtc(date) === value),
  );

export const CallSummaryCiteSchema = Schema.String.pipe(Schema.pattern(/^s\d+$/));

export const CallSummaryHandleSchema = Schema.String.pipe(Schema.pattern(/^(m|g)\d+$/));

export const CALL_SUMMARY_REINTERSECT_OWNER = "reintersect";

export const CallSummaryDateSchema = Schema.String.pipe(
  Schema.filter(isCalendarDate, { message: () => "Expected a calendar date as YYYY-MM-DD" }),
);

export const boundedText = (maxLength: number) =>
  Schema.Trim.pipe(Schema.minLength(1), Schema.maxLength(maxLength));

export const cites = (maxItems: number) =>
  Schema.Array(CallSummaryCiteSchema).pipe(Schema.minItems(1), Schema.maxItems(maxItems));

export const CallPurposeSchema = Schema.Literal(
  "decide",
  "explore",
  "review",
  "sync",
  "learn",
  "pitched",
  "assess",
);

export const CallSummaryItemKindSchema = Schema.Literal(
  "point",
  "agreement",
  "question",
  "figure",
  "claim",
  "concern",
  "idea",
  "lesson",
  "update",
  "quote",
);

const Handle = Schema.NullOr(CallSummaryHandleSchema);

const itemText = boundedText(CALL_SUMMARY_LIMITS.itemText);

const itemBase = { text: itemText, cites: cites(CALL_SUMMARY_LIMITS.itemCites) };

export const CallSummaryPointSchema = Schema.TaggedStruct("point", {
  ...itemBase,
  details: Schema.Array(itemText).pipe(Schema.maxItems(CALL_SUMMARY_LIMITS.pointDetails)),
});

export const CallSummaryAgreementSchema = Schema.TaggedStruct("agreement", { ...itemBase });

export const CallSummaryQuestionSchema = Schema.TaggedStruct("question", {
  ...itemBase,
  askedBy: Handle,
  answer: Schema.NullOr(Schema.Struct({ text: itemText, by: Handle })),
});

export const CallSummaryFigureSchema = Schema.TaggedStruct("figure", {
  label: boundedText(CALL_SUMMARY_LIMITS.figureLabel),
  value: boundedText(CALL_SUMMARY_LIMITS.figureValue),
  statedBy: Handle,
  cites: cites(CALL_SUMMARY_LIMITS.itemCites),
});

export const CallSummaryClaimSchema = Schema.TaggedStruct("claim", {
  ...itemBase,
  statedBy: Handle,
});

export const CallSummaryConcernSchema = Schema.TaggedStruct("concern", {
  ...itemBase,
  raisedBy: Handle,
  addressed: Schema.Boolean,
});

export const CallSummaryIdeaSchema = Schema.TaggedStruct("idea", {
  ...itemBase,
  by: Handle,
  backed: Schema.Boolean,
});

export const CallSummaryLessonSchema = Schema.TaggedStruct("lesson", {
  ...itemBase,
  tone: Schema.Literal("worked", "problem", "change"),
});

export const CallSummaryUpdateSchema = Schema.TaggedStruct("update", {
  ...itemBase,
  owner: Handle,
  status: Schema.Literal("done", "doing", "blocked"),
});

export const CallSummaryQuoteSchema = Schema.TaggedStruct("quote", { ...itemBase, by: Handle });

export const CallSummaryItemSchema = Schema.Union(
  CallSummaryPointSchema,
  CallSummaryAgreementSchema,
  CallSummaryQuestionSchema,
  CallSummaryFigureSchema,
  CallSummaryClaimSchema,
  CallSummaryConcernSchema,
  CallSummaryIdeaSchema,
  CallSummaryLessonSchema,
  CallSummaryUpdateSchema,
  CallSummaryQuoteSchema,
);

export const CallSummaryTopicSchema = Schema.Struct({
  title: boundedText(CALL_SUMMARY_LIMITS.topicTitle),
  purpose: CallPurposeSchema,
  items: Schema.Array(CallSummaryItemSchema).pipe(
    Schema.minItems(1),
    Schema.maxItems(CALL_SUMMARY_LIMITS.topicItems),
  ),
});

export const CallSummaryNextStepSchema = Schema.Struct({
  text: itemText,
  owner: Schema.NullOr(
    Schema.Union(CallSummaryHandleSchema, Schema.Literal(CALL_SUMMARY_REINTERSECT_OWNER)),
  ),
  due: Schema.NullOr(CallSummaryDateSchema),
  cites: cites(CALL_SUMMARY_LIMITS.itemCites),
});

export const CallSummaryHandlesSchema = Schema.Record({
  key: CallSummaryHandleSchema,
  value: Schema.Array(Schema.String).pipe(Schema.minItems(1)),
});

export const CallSummaryHandleCreditsSchema = Schema.Record({
  key: CallSummaryHandleSchema,
  value: Schema.Array(Schema.String).pipe(Schema.minItems(1)),
});

export const CallSummarySchema = Schema.Struct({
  schemaVersion: Schema.Literal(...CALL_SUMMARY_SCHEMA_VERSIONS),
  handles: Schema.optional(CallSummaryHandlesSchema),
  handleCredits: Schema.optional(CallSummaryHandleCreditsSchema),
  headline: boundedText(CALL_SUMMARY_LIMITS.headline),
  overview: Schema.Struct({
    text: boundedText(CALL_SUMMARY_LIMITS.overviewText),
    cites: cites(CALL_SUMMARY_LIMITS.overviewCites),
  }),
  purposes: Schema.Array(CallPurposeSchema).pipe(
    Schema.minItems(1),
    Schema.maxItems(CALL_SUMMARY_LIMITS.purposes),
  ),
  counterpart: Schema.NullOr(
    Schema.Struct({ name: boundedText(CALL_SUMMARY_LIMITS.counterpartName) }),
  ),
  nextSteps: Schema.Array(CallSummaryNextStepSchema).pipe(
    Schema.maxItems(CALL_SUMMARY_LIMITS.nextSteps),
  ),
  topics: Schema.Array(CallSummaryTopicSchema).pipe(Schema.maxItems(CALL_SUMMARY_LIMITS.topics)),
});

export type CallPurpose = typeof CallPurposeSchema.Type;

export type CallSummaryCitation = typeof CallSummaryCiteSchema.Type;

export type CallSummaryItemKind = typeof CallSummaryItemKindSchema.Type;

export type CallSummaryPoint = typeof CallSummaryPointSchema.Type;

export type CallSummaryAgreement = typeof CallSummaryAgreementSchema.Type;

export type CallSummaryQuestion = typeof CallSummaryQuestionSchema.Type;

export type CallSummaryFigure = typeof CallSummaryFigureSchema.Type;

export type CallSummaryClaim = typeof CallSummaryClaimSchema.Type;

export type CallSummaryConcern = typeof CallSummaryConcernSchema.Type;

export type CallSummaryIdea = typeof CallSummaryIdeaSchema.Type;

export type CallSummaryLesson = typeof CallSummaryLessonSchema.Type;

export type CallSummaryUpdate = typeof CallSummaryUpdateSchema.Type;

export type CallSummaryQuote = typeof CallSummaryQuoteSchema.Type;

export type CallSummaryItem = typeof CallSummaryItemSchema.Type;

export type CallSummaryTopic = typeof CallSummaryTopicSchema.Type;

export type CallSummaryNextStep = typeof CallSummaryNextStepSchema.Type;

export type CallSummaryHandles = typeof CallSummaryHandlesSchema.Type;

export type CallSummaryHandleCredits = typeof CallSummaryHandleCreditsSchema.Type;

export type CallSummary = typeof CallSummarySchema.Type;
