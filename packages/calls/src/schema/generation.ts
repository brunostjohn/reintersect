import { Schema } from "effect";
import { CALL_SUMMARY_LIMITS, CallPurposeSchema } from "./summary";

const CITE_DESCRIPTION = 'A transcript segment id shown in <transcript>, such as "s12".';

const text = (maxLength: number, description: string) =>
  Schema.propertySignature(
    Schema.String.pipe(Schema.minLength(1), Schema.maxLength(maxLength)),
  ).annotations({ description });

const cites = (maxItems: number) =>
  Schema.propertySignature(
    Schema.Array(Schema.String.annotations({ description: CITE_DESCRIPTION })).pipe(
      Schema.minItems(1),
      Schema.maxItems(maxItems),
    ),
  ).annotations({ description: "Segment ids that support this entry." });

const handle = (description: string) =>
  Schema.propertySignature(Schema.NullOr(Schema.String)).annotations({
    description: `${description} A participant handle from <participants>, such as "m1" or "g2", or null when unsure.`,
  });

const flag = (description: string) =>
  Schema.propertySignature(Schema.Boolean).annotations({ description });

const itemText = (description: string) => text(CALL_SUMMARY_LIMITS.itemText, description);

const itemCites = cites(CALL_SUMMARY_LIMITS.itemCites);

const purpose = Schema.propertySignature(CallPurposeSchema).annotations({
  description: "What this part of the call was for. Use decide when unsure.",
});

const PointGenerationSchema = Schema.Struct({
  kind: Schema.Literal("point"),
  text: itemText("The point in plain words, without segment ids."),
  details: Schema.propertySignature(
    Schema.Array(
      Schema.String.pipe(Schema.minLength(1), Schema.maxLength(CALL_SUMMARY_LIMITS.itemText)),
    ).pipe(Schema.maxItems(CALL_SUMMARY_LIMITS.pointDetails)),
  ).annotations({ description: "Up to four specifics under the point, shown as nested bullets." }),
  cites: itemCites,
}).annotations({ description: "A substantive statement or conclusion." });

const AgreementGenerationSchema = Schema.Struct({
  kind: Schema.Literal("agreement"),
  text: itemText("What the room agreed on, in plain words."),
  cites: itemCites,
}).annotations({ description: "Something the people on the call agreed on." });

const QuestionGenerationSchema = Schema.Struct({
  kind: Schema.Literal("question"),
  text: itemText("The question as it was asked, in plain words."),
  askedBy: handle("Who asked."),
  answer: Schema.propertySignature(
    Schema.NullOr(
      Schema.Struct({
        text: itemText("The answer given on the call."),
        by: handle("Who answered."),
      }),
    ),
  ).annotations({ description: "The answer given on the call, or null when it was left open." }),
  cites: itemCites,
}).annotations({ description: "A question raised on the call." });

const FigureGenerationSchema = Schema.Struct({
  kind: Schema.Literal("figure"),
  label: text(CALL_SUMMARY_LIMITS.figureLabel, "What the number measures, such as Price."),
  value: text(
    CALL_SUMMARY_LIMITS.figureValue,
    "The number exactly as it was said, with its unit and period.",
  ),
  statedBy: handle("Who said the number."),
  cites: itemCites,
}).annotations({ description: "A number someone stated." });

const ClaimGenerationSchema = Schema.Struct({
  kind: Schema.Literal("claim"),
  text: itemText("The claim in plain words."),
  statedBy: handle("Who made the claim."),
  cites: itemCites,
}).annotations({ description: "A factual assertion someone could check later." });

const ConcernGenerationSchema = Schema.Struct({
  kind: Schema.Literal("concern"),
  text: itemText("The concern in plain words."),
  raisedBy: handle("Who raised it."),
  addressed: flag("True when someone answered the concern on the call."),
  cites: itemCites,
}).annotations({ description: "A worry or objection raised on the call." });

const IdeaGenerationSchema = Schema.Struct({
  kind: Schema.Literal("idea"),
  text: itemText("The idea in plain words."),
  by: handle("Who suggested it."),
  backed: flag("True when others on the call supported the idea."),
  cites: itemCites,
}).annotations({ description: "A proposal or option someone floated." });

const LessonGenerationSchema = Schema.Struct({
  kind: Schema.Literal("lesson"),
  text: itemText("The lesson in plain words."),
  tone: Schema.propertySignature(Schema.Literal("worked", "problem", "change")).annotations({
    description:
      "worked when it went well, problem when it went wrong, change for what to do differently.",
  }),
  cites: itemCites,
}).annotations({ description: "Something learned from looking back at past work." });

const UpdateGenerationSchema = Schema.Struct({
  kind: Schema.Literal("update"),
  text: itemText("The status update in plain words."),
  owner: handle("Whose work it is."),
  status: Schema.propertySignature(Schema.Literal("done", "doing", "blocked")).annotations({
    description: "done, doing, or blocked.",
  }),
  cites: itemCites,
}).annotations({ description: "A status report on a piece of work." });

const QuoteGenerationSchema = Schema.Struct({
  kind: Schema.Literal("quote"),
  text: itemText("The words copied exactly from one transcript segment."),
  by: handle("Who said it."),
  cites: itemCites,
}).annotations({ description: "A line worth keeping in the speaker's exact words." });

export const CallSummaryItemGenerationSchema = Schema.Union(
  PointGenerationSchema,
  AgreementGenerationSchema,
  QuestionGenerationSchema,
  FigureGenerationSchema,
  ClaimGenerationSchema,
  ConcernGenerationSchema,
  IdeaGenerationSchema,
  LessonGenerationSchema,
  UpdateGenerationSchema,
  QuoteGenerationSchema,
);

export const CallSummaryTopicGenerationSchema = Schema.Struct({
  title: text(CALL_SUMMARY_LIMITS.topicTitle, "A short heading for the topic, two to six words."),
  purpose,
  items: Schema.propertySignature(
    Schema.Array(CallSummaryItemGenerationSchema).pipe(
      Schema.maxItems(CALL_SUMMARY_LIMITS.topicItems),
    ),
  ).annotations({ description: "The notes for this topic, one idea per item." }),
}).annotations({ description: "One subject the call covered." });

export const CallSummaryNextStepGenerationSchema = Schema.Struct({
  text: itemText("The commitment in plain words, without segment ids."),
  owner: Schema.propertySignature(Schema.NullOr(Schema.String)).annotations({
    description:
      'Who committed to it. A participant handle from <participants>, such as "m1" or "g2", "reintersect" when the people on the call asked Reintersect to do it, or null when unsure.',
  }),
  due: Schema.propertySignature(Schema.NullOr(Schema.String)).annotations({
    description: "The date it is due as YYYY-MM-DD when a date or day was said, or null.",
  }),
  cites: itemCites,
}).annotations({ description: "Something someone committed to do after the call." });

const topics = Schema.propertySignature(
  Schema.Array(CallSummaryTopicGenerationSchema).pipe(Schema.maxItems(CALL_SUMMARY_LIMITS.topics)),
).annotations({ description: "The topics in the order the call covered them." });

const nextSteps = Schema.propertySignature(
  Schema.Array(CallSummaryNextStepGenerationSchema).pipe(
    Schema.maxItems(CALL_SUMMARY_LIMITS.nextSteps),
  ),
).annotations({ description: "Commitments with owners and due dates." });

const callFields = {
  purposes: Schema.propertySignature(
    Schema.Array(CallPurposeSchema).pipe(
      Schema.minItems(1),
      Schema.maxItems(CALL_SUMMARY_LIMITS.purposes),
    ),
  ).annotations({ description: "The purposes of the call by weight, primary first." }),
  counterpart: Schema.propertySignature(
    Schema.NullOr(
      Schema.Struct({
        name: text(CALL_SUMMARY_LIMITS.counterpartName, "The company name as people say it."),
      }),
    ),
  ).annotations({ description: "The outside company the guests came from, or null." }),
  headline: text(CALL_SUMMARY_LIMITS.headline, "One short line naming what the call was about."),
  overview: Schema.propertySignature(
    Schema.Struct({
      text: text(CALL_SUMMARY_LIMITS.overviewText, "Two to four sentences on the call."),
      cites: cites(CALL_SUMMARY_LIMITS.overviewCites),
    }),
  ).annotations({ description: "What the call covered and where it landed." }),
};

export const CallSummaryChunkWireGenerationSchema = Schema.Struct({ topics, nextSteps });

export const CallSummaryReducePlanTopicGenerationSchema = Schema.Struct({
  title: text(CALL_SUMMARY_LIMITS.topicTitle, "A short heading for the merged topic."),
  purpose,
  parts: Schema.propertySignature(Schema.Array(Schema.String).pipe(Schema.minItems(1))).annotations(
    {
      description: 'Ids of the part topics in <items> that cover this subject, such as "t1".',
    },
  ),
}).annotations({ description: "One subject of the call, merged from part topics." });

export const CallSummaryReduceWireGenerationSchema = Schema.Struct({
  topics: Schema.propertySignature(
    Schema.Array(CallSummaryReducePlanTopicGenerationSchema).pipe(
      Schema.maxItems(CALL_SUMMARY_LIMITS.topics),
    ),
  ).annotations({ description: "The merged topics in the order the call covered them." }),
  ...callFields,
});

export const CallSummaryWireGenerationSchema = Schema.Struct({ topics, nextSteps, ...callFields });

export type CallSummaryItemGeneration = typeof CallSummaryItemGenerationSchema.Type;

export type CallSummaryTopicGeneration = typeof CallSummaryTopicGenerationSchema.Type;

export type CallSummaryNextStepGeneration = typeof CallSummaryNextStepGenerationSchema.Type;

export type CallSummaryChunkWireGeneration = typeof CallSummaryChunkWireGenerationSchema.Type;

export type CallSummaryReducePlanTopicGeneration =
  typeof CallSummaryReducePlanTopicGenerationSchema.Type;

export type CallSummaryReduceWireGeneration = typeof CallSummaryReduceWireGenerationSchema.Type;

export type CallSummaryWireGeneration = typeof CallSummaryWireGenerationSchema.Type;
