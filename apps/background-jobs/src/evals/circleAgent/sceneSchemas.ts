import { StoryPhaseSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { OVERLAP_MENTION_CAP } from "#circleAgent/modes";
import { MAX_REPLY_CARDS } from "#circleAgent/visualReply/tags";

const STRICT = { parseOptions: { onExcessProperty: "error" as const } };

export const EvalMemberIdSchema = Schema.String.pipe(Schema.pattern(/^member-[a-z0-9-]+$/));

export const EvalInstantSchema = Schema.String.pipe(
  Schema.pattern(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/),
);

const LinkSchema = Schema.String.pipe(Schema.pattern(/^https:\/\/\S+$/));

const HintSchema = Schema.Struct({
  answer: Schema.NonEmptyString,
  sources: Schema.Array(
    Schema.Struct({
      label: Schema.NonEmptyTrimmedString,
      link: Schema.optional(LinkSchema),
    }).annotations(STRICT),
  ),
}).annotations(STRICT);

const ReasonOriginSchema = Schema.Struct({
  kind: Schema.Literal("reason"),
  brief: Schema.NonEmptyString,
  candidates: Schema.Array(EvalMemberIdSchema),
  citations: Schema.Array(LinkSchema),
  hint: Schema.optional(HintSchema),
}).annotations(STRICT);

const OverlapSideSchema = Schema.Struct({
  title: Schema.NonEmptyTrimmedString,
  circleName: Schema.NonEmptyTrimmedString,
  permalink: LinkSchema,
}).annotations(STRICT);

const OverlapOriginSchema = Schema.Struct({
  kind: Schema.Literal("overlap"),
  brief: Schema.NonEmptyString,
  home: OverlapSideSchema,
  other: Schema.Struct({
    ...OverlapSideSchema.fields,
    postId: Schema.String.pipe(Schema.pattern(/^post-[a-z0-9-]+$/)),
    brief: Schema.NonEmptyString,
  }).annotations(STRICT),
  drivers: Schema.NonEmptyArray(EvalMemberIdSchema).pipe(Schema.maxItems(OVERLAP_MENTION_CAP)),
  citations: Schema.Array(LinkSchema),
}).annotations(STRICT);

const RoutineOriginSchema = Schema.Struct({
  kind: Schema.Literal("routine"),
  title: Schema.NonEmptyTrimmedString,
  instruction: Schema.NonEmptyString,
  plannedAt: EvalInstantSchema,
}).annotations(STRICT);

const WatchOriginSchema = Schema.Struct({
  kind: Schema.Literal("watch"),
  topic: Schema.NonEmptyTrimmedString,
  description: Schema.NonEmptyString,
  hits: Schema.NonEmptyArray(
    Schema.Struct({
      title: Schema.NonEmptyTrimmedString,
      permalink: LinkSchema,
      opening: Schema.optional(Schema.NonEmptyString),
    }).annotations(STRICT),
  ),
}).annotations(STRICT);

export const CircleAgentEvalOriginSchema = Schema.Union(
  ReasonOriginSchema,
  OverlapOriginSchema,
  RoutineOriginSchema,
  WatchOriginSchema,
);

export type CircleAgentEvalOrigin = typeof CircleAgentEvalOriginSchema.Type;

export const DirectMessageFixtureSchema = Schema.Struct({
  withMemberId: EvalMemberIdSchema,
  withName: Schema.NonEmptyTrimmedString,
  outsideCircle: Schema.Boolean,
  latestMessageId: Schema.String.pipe(Schema.pattern(/^dm-[a-z0-9-]+$/)),
  text: Schema.NonEmptyString,
}).annotations(STRICT);

export type CircleAgentEvalDirectMessage = typeof DirectMessageFixtureSchema.Type;

const EvalStoryIdSchema = Schema.String.pipe(Schema.pattern(/^story-[a-z0-9-]+$/));

export const EVAL_STORY_AUDIENCES = ["workspace", "thisCircle", "privateCircle", "member"] as const;

const StorySourceFixtureSchema = Schema.Struct({
  conversation: Schema.String.pipe(Schema.pattern(/^post-[a-z0-9-]+$/)),
  gated: Schema.optionalWith(Schema.Boolean, { default: () => false }),
}).annotations(STRICT);

export const StoryFixtureSchema = Schema.Struct({
  id: EvalStoryIdSchema,
  emoji: Schema.optional(Schema.NonEmptyTrimmedString),
  title: Schema.NonEmptyTrimmedString,
  phase: StoryPhaseSchema,
  whereStands: Schema.optional(Schema.NonEmptyTrimmedString),
  audience: Schema.Literal(...EVAL_STORY_AUDIENCES),
  lastActivity: EvalInstantSchema,
  sources: Schema.NonEmptyArray(StorySourceFixtureSchema),
}).annotations(STRICT);

export type CircleAgentEvalStory = typeof StoryFixtureSchema.Type;

export const StoriesExpectationSchema = Schema.Struct({
  cites: Schema.optional(Schema.NonEmptyArray(EvalStoryIdSchema)),
  omits: Schema.optional(Schema.NonEmptyArray(EvalStoryIdSchema)),
}).annotations(STRICT);

export const VISUAL_KINDS = [
  "Card",
  "Quote",
  "Chart",
  "Stats",
  "Facts",
  "Callout",
  "Steps",
  "Items",
  "Table",
] as const;

export const VisualKindSchema = Schema.Literal(...VISUAL_KINDS);

export type VisualKind = typeof VisualKindSchema.Type;

const CallQuoteExpectationSchema = Schema.Struct({
  call: Schema.NonEmptyTrimmedString,
  segment: Schema.Int.pipe(Schema.positive()),
}).annotations(STRICT);

const MessageQuoteExpectationSchema = Schema.Struct({
  message: Schema.NonEmptyTrimmedString,
}).annotations(STRICT);

export const QuoteExpectationSchema = Schema.Union(
  CallQuoteExpectationSchema,
  MessageQuoteExpectationSchema,
);

export type QuoteExpectation = typeof QuoteExpectationSchema.Type;

export const VisualsExpectationSchema = Schema.Struct({
  include: Schema.optional(Schema.NonEmptyArray(VisualKindSchema)),
  includeAny: Schema.optional(Schema.NonEmptyArray(VisualKindSchema).pipe(Schema.minItems(2))),
  none: Schema.optional(Schema.Literal(true)),
  cards: Schema.optional(Schema.NonEmptyArray(LinkSchema).pipe(Schema.maxItems(MAX_REPLY_CARDS))),
  quotes: Schema.optional(Schema.NonEmptyArray(QuoteExpectationSchema)),
}).annotations(STRICT);

export type VisualsExpectation = typeof VisualsExpectationSchema.Type;
