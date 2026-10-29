import type { ChartAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
import { STORY_PHASES, type StoryPhase } from "@reintersect/effect/schema";
import { Array, Schema } from "effect";
import { STORY_THEME_TITLE_MAX_WORDS } from "#stories/themes/judgePrompt";

export const STORY_UPDATE_MAX_OPS = 8;

export const STORY_PARAGRAPH_MAX_SENTENCES = 6;

export const STORY_NOW_MAX_PARAGRAPHS = 2;

export const STORY_HISTORY_ENTRY_MAX_SENTENCES = 2;

export const STORY_FOLD_MIN_ENTRIES = 2;

export const STORY_WHERE_STANDS_MAX_WORDS = 20;

export const STORY_SUMMARY_MAX_WORDS = 20;

export const STORY_TITLE_MAX_WORDS = STORY_THEME_TITLE_MAX_WORDS;

export const STORY_CHART_TITLE_MAX_WORDS = 8;

export const STORY_CHART_MIN_POINTS = 2;

export const STORY_CHART_MAX_POINTS = 12;

export const STORY_RUN_MAX_MESSAGES = 3;

export const STORY_MAX_WRITER_RUNS = 3;

export const STORY_CHART_KINDS = ["bar", "line"] as const satisfies ReadonlyArray<
  ChartAttrs["kind"]
>;

export const STORY_CHART_METRICS = [
  "activityByWeek",
  "decisionsByMonth",
  "conversationsByPhase",
] as const;

export const STORY_WRITER_PHASES = Array.filter(
  STORY_PHASES,
  (phase): phase is Exclude<StoryPhase, "quiet"> => phase !== "quiet",
);

export const STORY_NO_CHANGE_REASONS = ["nothing_new", "already_covered", "only_noise"] as const;

const CiteSchema = Schema.String.annotations({
  description: "An evidence key, such as e12 for new evidence or a3 for evidence the story cites",
});

const BlockIdSchema = Schema.String.annotations({ description: "A block id from the block list" });

const WhySchema = Schema.String.annotations({
  description: "Why this change is right, in one short sentence",
});

const OverridesHumanSchema = Schema.Boolean.annotations({
  description: "True when this replaces something a person wrote or set",
});

const ContradictingEvidenceSchema = Schema.Array(CiteSchema).annotations({
  description:
    "When overriding a person, the evidence keys newer than their edit that contradict it; otherwise empty",
});

const opKind = <const Kind extends string>(kind: Kind) =>
  Schema.Literal(kind).annotations({ description: `The ${kind} op` });

export const StorySentenceSchema = Schema.Struct({
  text: Schema.String.annotations({ description: "Exactly one plain sentence" }),
  cite: Schema.Array(CiteSchema).annotations({
    description: "The evidence keys behind the sentence, at least 1",
  }),
}).annotations({ description: "One sentence and the evidence behind it" });

export const StoryParagraphSchema = Schema.Struct({
  sentences: Schema.Array(StorySentenceSchema).annotations({
    description: `The paragraph's sentences, 1 to ${STORY_PARAGRAPH_MAX_SENTENCES}`,
  }),
}).annotations({ description: "One paragraph" });

const ParagraphsSchema = Schema.Array(StoryParagraphSchema).annotations({
  description: "The new paragraphs, at least 1",
});

const HistorySentencesSchema = Schema.Array(StorySentenceSchema).annotations({
  description: `The entry's sentences, 1 to ${STORY_HISTORY_ENTRY_MAX_SENTENCES}; code adds the date`,
});

export const RewriteNowSchema = Schema.Struct({
  kind: opKind("RewriteNow"),
  paragraphs: Schema.Array(StoryParagraphSchema).annotations({
    description: `The whole new Now, 1 to ${STORY_NOW_MAX_PARAGRAPHS} paragraphs`,
  }),
  why: WhySchema,
}).annotations({ description: "Replace the writer's Now with a fresh summary" });

export const AddGatedNowSentenceSchema = Schema.Struct({
  kind: opKind("AddGatedNowSentence"),
  sentence: StorySentenceSchema,
}).annotations({
  description: "Add one private sentence to Now that only this pass's readers see",
});

export const AddHistorySchema = Schema.Struct({
  kind: opKind("AddHistory"),
  sentences: HistorySentencesSchema,
}).annotations({ description: "Add one dated entry to History" });

export const FoldHistorySchema = Schema.Struct({
  kind: opKind("FoldHistory"),
  blockIds: Schema.Array(BlockIdSchema).annotations({
    description: `The History entries to fold into one, at least ${STORY_FOLD_MIN_ENTRIES}`,
  }),
  sentences: HistorySentencesSchema,
  why: WhySchema,
  overridesHuman: OverridesHumanSchema,
  contradictingEvidence: ContradictingEvidenceSchema,
}).annotations({ description: "Replace older History entries with one shorter entry" });

export const ReviseBlockSchema = Schema.Struct({
  kind: opKind("ReviseBlock"),
  blockId: BlockIdSchema,
  paragraphs: ParagraphsSchema,
  why: WhySchema,
  overridesHuman: OverridesHumanSchema,
  contradictingEvidence: ContradictingEvidenceSchema,
}).annotations({
  description: "Rewrite one of your blocks, or a requested block that newer evidence contradicts",
});

export const InsertSectionSchema = Schema.Struct({
  kind: opKind("InsertSection"),
  afterBlockId: BlockIdSchema,
  heading: Schema.NullOr(Schema.String).annotations({
    description: "The section heading, or null to extend the section it lands in",
  }),
  paragraphs: ParagraphsSchema,
}).annotations({ description: "Insert a new section after the title or a body block" });

export const DeleteBlockSchema = Schema.Struct({
  kind: opKind("DeleteBlock"),
  blockId: BlockIdSchema,
  why: WhySchema,
  overridesHuman: OverridesHumanSchema,
  contradictingEvidence: ContradictingEvidenceSchema,
}).annotations({
  description: "Delete one of your blocks, or a requested block that newer evidence contradicts",
});

export const SetStatusSchema = Schema.Struct({
  kind: opKind("SetStatus"),
  phase: Schema.Literal(...STORY_WRITER_PHASES).annotations({
    description: "Where the story's loop is",
  }),
  waitingOn: Schema.Array(
    Schema.String.annotations({ description: "A member id from the waiting-on candidates" }),
  ).annotations({ description: "Who the story waits on; empty unless the phase is waiting" }),
  evidence: Schema.Array(CiteSchema).annotations({
    description: "The evidence keys that show the phase, at least 1",
  }),
  whereStands: Schema.NullOr(StorySentenceSchema).annotations({
    description: `One cited sentence of at most ${STORY_WHERE_STANDS_MAX_WORDS} words with what the row can't show, or null when there's nothing to add`,
  }),
  why: WhySchema,
  overridesHuman: OverridesHumanSchema,
  contradictingEvidence: ContradictingEvidenceSchema,
}).annotations({ description: "Set the story's phase and where-it-stands line" });

export const RetitleSchema = Schema.Struct({
  kind: opKind("Retitle"),
  title: Schema.String.annotations({
    description: `The new title, at most ${STORY_TITLE_MAX_WORDS} words in sentence case`,
  }),
  emoji: Schema.String.annotations({ description: "Exactly one emoji" }),
  why: WhySchema,
  overridesHuman: OverridesHumanSchema,
  contradictingEvidence: ContradictingEvidenceSchema,
}).annotations({ description: "Rename the story" });

export const MetricChartDataSchema = Schema.Struct({
  source: Schema.Literal("metric").annotations({
    description: "The numbers come from a story metric that code computes",
  }),
  metric: Schema.Literal(...STORY_CHART_METRICS).annotations({
    description:
      "activityByWeek for activity per week, decisionsByMonth for Decisions per month, conversationsByPhase for conversations in each phase",
  }),
}).annotations({ description: "A chart of a metric computed from the story's sources" });

export const StoryChartPointSchema = Schema.Struct({
  label: Schema.String.annotations({ description: "The point's label, such as a week or a name" }),
  value: Schema.Number.annotations({
    description: "The point's value, exactly as a cited entry states it",
  }),
}).annotations({ description: "One point on the chart" });

export const EvidenceChartDataSchema = Schema.Struct({
  source: Schema.Literal("evidence").annotations({
    description: "The numbers come from cited evidence",
  }),
  points: Schema.Array(StoryChartPointSchema).annotations({
    description: `The points, ${STORY_CHART_MIN_POINTS} to ${STORY_CHART_MAX_POINTS}, each value stated in a cited entry`,
  }),
  cite: Schema.Array(CiteSchema).annotations({
    description: "The evidence keys that state the numbers, at least 1",
  }),
}).annotations({ description: "A chart of numbers that cited evidence states" });

export const InsertChartSchema = Schema.Struct({
  kind: opKind("InsertChart"),
  afterBlockId: BlockIdSchema,
  title: StorySentenceSchema.annotations({
    description: `The chart's cited title, at most ${STORY_CHART_TITLE_MAX_WORDS} words`,
  }),
  chartKind: Schema.Literal(...STORY_CHART_KINDS).annotations({
    description: "bar for amounts by period or category, line for a trend over time",
  }),
  data: Schema.Union(MetricChartDataSchema, EvidenceChartDataSchema).annotations({
    description: "Where the chart's numbers come from",
  }),
}).annotations({ description: "Insert a chart after the title or a body block" });

export const InsertMessageRunSchema = Schema.Struct({
  kind: opKind("InsertMessageRun"),
  afterBlockId: BlockIdSchema,
  heading: Schema.NullOr(Schema.String).annotations({
    description: "A heading for a new section, or null to extend the section it lands in",
  }),
  narration: StorySentenceSchema.annotations({
    description: "One cited sentence of narration that the messages then prove",
  }),
  messages: Schema.Array(CiteSchema).annotations({
    description: `The evidence keys of 1 to ${STORY_RUN_MAX_MESSAGES} quotable messages from one Conversation or DM, shown word for word`,
  }),
}).annotations({
  description:
    "Insert one sentence of narration and then the people's own messages that prove it, after the title or a body block",
});

export const StoryOpSchema = Schema.Union(
  RewriteNowSchema,
  AddGatedNowSentenceSchema,
  AddHistorySchema,
  FoldHistorySchema,
  ReviseBlockSchema,
  InsertSectionSchema,
  DeleteBlockSchema,
  SetStatusSchema,
  RetitleSchema,
  InsertChartSchema,
  InsertMessageRunSchema,
).annotations({ description: "One change to the story" });

export const SubmitStoryUpdateSchema = Schema.Struct({
  ops: Schema.Array(StoryOpSchema).annotations({
    description: `The changes, in order, at most ${STORY_UPDATE_MAX_OPS}`,
  }),
  summary: Schema.String.annotations({
    description: `One line for the revision history saying what changed, at most ${STORY_SUMMARY_MAX_WORDS} words`,
  }),
});

export const NoChangeSchema = Schema.Struct({
  reason: Schema.Literal(...STORY_NO_CHANGE_REASONS).annotations({
    description:
      "nothing_new when nothing happened, already_covered when the story says it, only_noise when the new material doesn't matter",
  }),
});

export type StorySentence = typeof StorySentenceSchema.Type;

export type StoryParagraph = typeof StoryParagraphSchema.Type;

export type StoryOp = typeof StoryOpSchema.Type;

export type StoryOpKind = StoryOp["kind"];

export type StoryChartPoint = typeof StoryChartPointSchema.Type;

export type SubmitStoryUpdate = typeof SubmitStoryUpdateSchema.Type;

export type NoChange = typeof NoChangeSchema.Type;

export const STORY_WRITE_PROBLEM_KINDS = [
  "shape",
  "multipleSentences",
  "uncited",
  "unknownCite",
  "uncoveredCite",
  "otherGateOnly",
  "mixedGates",
  "unknownBlock",
  "wrongRegion",
  "wrongPass",
  "wrongGate",
  "conflictingOps",
  "humanEdit",
  "nowBudget",
  "gatedNowBudget",
  "historyFull",
  "historyBudget",
  "sectionBudget",
  "totalBudget",
  "growthBudget",
  "privateBudget",
  "resurrectsDeletion",
  "waitingOnUnknown",
  "doneUncited",
  "phaseUnsupported",
  "titleList",
  "chartBudget",
  "chartNumberUncited",
  "runMessages",
  "runBudget",
  "inexactQuote",
  "whereStands",
  "fixedText",
  "voice",
  "probableCredit",
  "unnamedVoiceCredit",
] as const;

export const StoryWriteProblemSchema = Schema.Struct({
  kind: Schema.Literal(...STORY_WRITE_PROBLEM_KINDS),
  opIndex: Schema.NullOr(Schema.NonNegativeInt),
  message: Schema.String,
});

export type StoryWriteProblem = typeof StoryWriteProblemSchema.Type;

export type StoryWriteProblemKind = StoryWriteProblem["kind"];

export const STORY_OP_DROP_REASONS = ["requestedBlock", "personBlock", "budgetAfterDrops"] as const;

export const StoryOpDropSchema = Schema.Struct({
  opIndex: Schema.NonNegativeInt,
  reason: Schema.Literal(...STORY_OP_DROP_REASONS),
});

export type StoryOpDrop = typeof StoryOpDropSchema.Type;
