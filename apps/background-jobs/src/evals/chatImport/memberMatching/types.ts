import type { Option } from "effect";
import type {
  MatchGuard,
  SuggestionMember,
  SuggestionPerson,
} from "#chatImport/memberSuggestions/types";
import type { ChatImportProvider } from "#chatImport/types";
import { Schema } from "effect";
import { REASONING_EFFORTS, type ReasoningEffort } from "#ai";

export const MATCHING_CATEGORIES = [
  "font-script",
  "font-fraktur",
  "font-double-struck",
  "font-bold",
  "fullwidth",
  "enclosed",
  "squared",
  "small-caps",
  "zalgo",
  "emoji",
  "clan-tag",
  "status-tag",
  "pronouns",
  "leetspeak",
  "xx-wrapper",
  "homoglyph",
  "invisible",
  "rtl-override",
  "spaced-letters",
  "discriminator",
  "server-nickname",
  "initials-year",
  "decoy-username",
  "reversed-order",
  "nickname-legal",
  "single-word",
  "cyrillic",
  "greek",
  "cjk",
  "joke-handle",
  "accents",
  "handle-evidence",
  "plain",
  "first-name-only",
  "surname-only",
  "two-members-one-person",
  "one-member-many-people",
  "impostor",
  "equal-fit",
  "slack-personal-email",
  "slack-display-nickname",
  "slack-email-local",
  "slack-guest",
  "held-out",
] as const;

export const MatchingCategorySchema = Schema.Literal(...MATCHING_CATEGORIES);

export type MatchingCategory = typeof MatchingCategorySchema.Type;

export interface MatchingCase {
  readonly id: string;
  readonly provider: ChatImportProvider;
  readonly categories: ReadonlyArray<MatchingCategory>;
  readonly members: ReadonlyArray<SuggestionMember>;
  readonly people: ReadonlyArray<SuggestionPerson>;
  readonly gold: { readonly [memberId: string]: string | null };
}

export type MatchingClassifier = "jev" | "llm";

export const MATCHING_SPLITS = ["dev", "held-out", "all"] as const;

export const MatchingSplitSchema = Schema.Literal(...MATCHING_SPLITS);

export type MatchingSplit = typeof MatchingSplitSchema.Type;

export interface MatchingRunOptions {
  readonly offline: boolean;
  readonly classifier: Option.Option<MatchingClassifier>;
  readonly model: Option.Option<string>;
  readonly reasoning: Option.Option<ReasoningEffort>;
  readonly jevModel: Option.Option<string>;
  readonly runs: number;
  readonly seed: number;
  readonly split: MatchingSplit;
  readonly categories: ReadonlyArray<MatchingCategory>;
  readonly out: Option.Option<string>;
}

export type MatchingFloor = "high" | "medium";

export interface MatchingRescoreOptions {
  readonly artifact: string;
  readonly floor: MatchingFloor;
  readonly guards: boolean;
  readonly partner: Option.Option<string>;
  readonly partnerMinSame: number;
}

export interface MatchingCompareOptions {
  readonly baseline: string;
  readonly candidate: string;
}

export type MatchingCommand =
  | { readonly _tag: "validate" }
  | { readonly _tag: "run"; readonly options: MatchingRunOptions }
  | { readonly _tag: "rescore"; readonly options: MatchingRescoreOptions }
  | { readonly _tag: "compare"; readonly options: MatchingCompareOptions };

const Ratio = Schema.NullOr(Schema.Number);

export const FloorMetricsSchema = Schema.Struct({
  suggestions: Schema.Number,
  correct: Schema.Number,
  falsePositives: Schema.Number,
  precision: Ratio,
  recall: Ratio,
});

export type FloorMetrics = typeof FloorMetricsSchema.Type;

export const CategoryMetricsSchema = Schema.Struct({
  category: MatchingCategorySchema,
  members: Schema.Number,
  matchable: Schema.Number,
  shortlistRecall: Ratio,
  high: FloorMetricsSchema,
});

export type CategoryMetrics = typeof CategoryMetricsSchema.Type;

export const FalsePositiveSchema = Schema.Struct({
  run: Schema.Number,
  floor: Schema.Literal("high", "medium"),
  caseId: Schema.String,
  memberName: Schema.String,
  picked: Schema.String,
  gold: Schema.NullOr(Schema.String),
});

export type FalsePositive = typeof FalsePositiveSchema.Type;

export const RunMetricsSchema = Schema.Struct({
  run: Schema.Number,
  members: Schema.Number,
  matchable: Schema.Number,
  goldNull: Schema.Number,
  shortlisted: Schema.Number,
  shortlistRecall: Ratio,
  shortlistMisses: Schema.Array(Schema.String),
  high: Schema.NullOr(FloorMetricsSchema),
  medium: Schema.NullOr(FloorMetricsSchema),
  calls: Schema.Struct({
    jev: Schema.Number,
    llm: Schema.Number,
    jevFallbacks: Schema.Number,
    unanswered: Schema.Number,
    invalid: Schema.Number,
  }),
  costUsd: Schema.Number,
  jevInputTokens: Schema.Number,
  durationMs: Schema.Number,
  categories: Schema.Array(CategoryMetricsSchema),
  falsePositives: Schema.Array(FalsePositiveSchema),
});

export type RunMetrics = typeof RunMetricsSchema.Type;

export const MatchingIdentitySchema = Schema.Struct({
  corpusVersion: Schema.String,
  promptVersion: Schema.String,
  jevQuestionsVersion: Schema.String,
  offline: Schema.Boolean,
  classifier: Schema.Literal("jev", "llm", "none"),
  llmModel: Schema.NullOr(Schema.String),
  reasoningEffort: Schema.NullOr(Schema.Literal(...REASONING_EFFORTS)),
  jevModel: Schema.NullOr(Schema.String),
  floor: Schema.Literal("high", "medium", "low"),
  runs: Schema.Number,
  seed: Schema.Number,
  split: Schema.optionalWith(MatchingSplitSchema, { default: () => "dev" as const }),
  categories: Schema.Array(MatchingCategorySchema),
  cases: Schema.Number,
  shortlistSize: Schema.Number,
  shortlistFloor: Schema.Number,
});

export type MatchingIdentity = typeof MatchingIdentitySchema.Type;

export const GateCheckSchema = Schema.Struct({
  run: Schema.Number,
  gate: Schema.String,
  bound: Schema.Literal("atLeast", "atMost"),
  threshold: Schema.Number,
  measured: Schema.NullOr(Schema.Number),
  passed: Schema.Boolean,
});

export type GateCheck = typeof GateCheckSchema.Type;

export const MatchingArtifactHeaderSchema = Schema.Struct({
  mode: Schema.Literal("chat-import-member-matching-run"),
  createdAt: Schema.String,
  identity: MatchingIdentitySchema,
  runs: Schema.Array(RunMetricsSchema),
  gates: Schema.Array(GateCheckSchema),
});

export type MatchingArtifactHeader = typeof MatchingArtifactHeaderSchema.Type;

export const MatchGuardSchema = Schema.Literal(
  "weakEvidence",
  "handlePointsElsewhere",
  "conflictingName",
  "fitsAnotherMember",
  "anotherCandidateFits",
) satisfies Schema.Schema<MatchGuard>;

export const MemberResultSchema = Schema.Struct({
  run: Schema.Number,
  caseId: Schema.String,
  memberId: Schema.String,
  memberName: Schema.String,
  categories: Schema.Array(MatchingCategorySchema),
  gold: Schema.NullOr(Schema.String),
  shortlist: Schema.Array(Schema.String),
  labels: Schema.Record({ key: Schema.String, value: Schema.String }),
  picked: Schema.NullOr(Schema.String),
  confidence: Schema.NullOr(Schema.Literal("high", "medium", "low")),
  answeredBy: Schema.NullOr(Schema.Literal("jev", "llm", "none")),
  jevFallback: Schema.Boolean,
  invalid: Schema.Boolean,
  costUsd: Schema.Number,
  jevInputTokens: Schema.Number,
  jevSignals: Schema.NullOr(
    Schema.Struct({
      choice: Schema.Number,
      same: Schema.Number,
      firstNameOnly: Schema.Number,
      pointsElsewhere: Schema.Number,
      otherSame: Schema.Number,
    }),
  ),
  guard: Schema.optionalWith(Schema.NullOr(MatchGuardSchema), { default: () => null }),
  suggestedHigh: Schema.NullOr(Schema.String),
  suggestedMedium: Schema.NullOr(Schema.String),
});

export type MemberResult = typeof MemberResultSchema.Type;

export const MatchingArtifactSchema = Schema.Struct({
  ...MatchingArtifactHeaderSchema.fields,
  members: Schema.Array(MemberResultSchema),
});
