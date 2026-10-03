import type { GroupingStats } from "@reintersect/slack-export/grouping";
import type { ReasoningEffort } from "#ai";
import type {
  GroupingScore,
  SweepReport,
  WorkspaceChannelCount,
} from "#evals/slack/workspace/types";
import { type Option, Schema } from "effect";
import { REASONING_EFFORTS } from "#ai";

export const GroupingRevealSchema = Schema.Literal("none", "export", "sample");

export type GroupingReveal = typeof GroupingRevealSchema.Type;

export type GroupingClassifier = "jev" | "llm";

export const GroupingStageStubsSchema = Schema.Struct({
  naming: Schema.Boolean,
  escalation: Schema.Boolean,
});

export type GroupingStageStubs = typeof GroupingStageStubsSchema.Type;

export interface GroupingRunOptions {
  readonly sizes: ReadonlyArray<WorkspaceChannelCount>;
  readonly seeds: ReadonlyArray<number>;
  readonly reveal: GroupingReveal;
  readonly sweepPages: Option.Option<number>;
  readonly probeBudget: Option.Option<number>;
  readonly probe: boolean;
  readonly offline: boolean;
  readonly namingModel: Option.Option<string>;
  readonly namingProviderOrder: Option.Option<ReadonlyArray<string>>;
  readonly namingReasoningEffort: Option.Option<ReasoningEffort>;
  readonly escalation: Option.Option<GroupingClassifier>;
  readonly escalationModel: Option.Option<string>;
  readonly escalationProviderOrder: Option.Option<ReadonlyArray<string>>;
  readonly escalationReasoningEffort: Option.Option<ReasoningEffort>;
  readonly embeddingModel: Option.Option<string>;
  readonly embeddings: boolean;
  readonly stubs: GroupingStageStubs;
  readonly judge: boolean;
  readonly out: Option.Option<string>;
}

export interface GroupingCompareOptions {
  readonly baseline: string;
  readonly candidate: string;
}

export type GroupingCommand =
  | { readonly _tag: "run"; readonly options: GroupingRunOptions }
  | { readonly _tag: "compare"; readonly options: GroupingCompareOptions };

export const GroupingPassSchema = Schema.Literal("initial", "probed");

export type GroupingPass = typeof GroupingPassSchema.Type;

export interface StageTimings {
  readonly map: number;
  readonly naming: number;
  readonly escalation: number;
  readonly assemble: number;
}

export interface GroupingModels {
  readonly naming: string;
  readonly escalation: string | null;
  readonly embedding: string | null;
}

export interface CircleNameVerdict {
  readonly recognisable: number;
  readonly generic: boolean;
}

export interface JudgedCircle {
  readonly name: string;
  readonly emoji: string;
  readonly description: string;
  readonly gold: string;
  readonly channels: number;
  readonly verdict: CircleNameVerdict | null;
}

export interface GroupingJudgeReport {
  readonly circles: ReadonlyArray<JudgedCircle>;
  readonly costUsd: number;
}

export interface DecisionChanges {
  readonly changed: number;
  readonly nonEvidence: number;
}

export interface GroupingPassReport {
  readonly pass: GroupingPass;
  readonly score: GroupingScore;
  readonly stats: GroupingStats;
  readonly probeChannels: number;
  readonly timingsMs: StageTimings;
  readonly costUsd: number | null;
  readonly models: GroupingModels;
  readonly mapReused: boolean;
  readonly changes: DecisionChanges | null;
  readonly judge: GroupingJudgeReport | null;
}

export interface GroupingWorkspaceReport {
  readonly size: WorkspaceChannelCount;
  readonly seed: number;
  readonly workspaceName: string;
  readonly channels: number;
  readonly sweep: SweepReport | null;
  readonly passes: ReadonlyArray<GroupingPassReport>;
}

export interface GroupingFailure {
  readonly size: WorkspaceChannelCount;
  readonly seed: number;
  readonly pass: GroupingPass;
  readonly error: string;
}

const Percentiles = Schema.Struct({
  p50: Schema.NullOr(Schema.Number),
  p95: Schema.NullOr(Schema.Number),
});

export type StagePercentiles = typeof Percentiles.Type;

export const GroupingJudgeSummarySchema = Schema.Struct({
  mean: Schema.NullOr(Schema.Number),
  genericRate: Schema.NullOr(Schema.Number),
  judged: Schema.Int,
  unjudged: Schema.Int,
  costUsd: Schema.Number,
});

export type GroupingJudgeSummary = typeof GroupingJudgeSummarySchema.Type;

export const GroupingSummaryRowSchema = Schema.Struct({
  size: Schema.Int,
  pass: GroupingPassSchema,
  workspaces: Schema.Int,
  failures: Schema.Int,
  structuralFailures: Schema.Int,
  pairwisePrecision: Schema.Number,
  pairwiseRecall: Schema.Number,
  pairwiseF1: Schema.Number,
  ari: Schema.Number,
  placementCoverage: Schema.Number,
  inactivePrecision: Schema.Number,
  inactiveRecall: Schema.Number,
  foldPrecision: Schema.Number,
  foldRecall: Schema.Number,
  foldTargetAccuracy: Schema.Number,
  botFeedPrecision: Schema.Number,
  botFeedRecall: Schema.Number,
  archivedAccuracy: Schema.Number,
  flagRate: Schema.Number,
  flagPrecision: Schema.Number,
  wrongUnflaggedRate: Schema.Number,
  groups: Schema.Number,
  goldCircles: Schema.Number,
  sweepDays: Schema.NullOr(Schema.Number),
  timingsMs: Schema.Struct({
    map: Percentiles,
    naming: Percentiles,
    escalation: Percentiles,
    assemble: Percentiles,
    total: Percentiles,
  }),
  costUsd: Schema.Number,
  costUnknown: Schema.Int,
  judge: Schema.NullOr(GroupingJudgeSummarySchema),
});

export type GroupingSummaryRow = typeof GroupingSummaryRowSchema.Type;

const ReasoningEffortSchema = Schema.Literal(...REASONING_EFFORTS);

export const GroupingJudgeIdentitySchema = Schema.Struct({
  model: Schema.String,
  reasoningEffort: ReasoningEffortSchema,
  promptVersion: Schema.String,
});

export const GroupingSweepBudgetSchema = Schema.Struct({
  size: Schema.Int,
  sweepPages: Schema.Int,
  probeBudget: Schema.Int,
});

export type GroupingSweepBudget = typeof GroupingSweepBudgetSchema.Type;

export const GroupingSweepBudgetsSchema = Schema.NullOr(Schema.Array(GroupingSweepBudgetSchema));

export const GroupingRunIdentitySchema = Schema.Struct({
  promptVersion: Schema.String,
  corpusVersion: Schema.String,
  offline: Schema.Boolean,
  stubs: GroupingStageStubsSchema,
  reveal: GroupingRevealSchema,
  sweepBudgets: GroupingSweepBudgetsSchema,
  probe: Schema.Boolean,
  sizes: Schema.Array(Schema.Int),
  seeds: Schema.Array(Schema.Int),
  namingModel: Schema.String,
  namingProviderOrder: Schema.NullOr(Schema.Array(Schema.String)),
  namingReasoningEffort: Schema.NullOr(ReasoningEffortSchema),
  classifier: Schema.Literal("jev", "llm", "none"),
  jevModel: Schema.NullOr(Schema.String),
  escalationModel: Schema.NullOr(Schema.String),
  escalationProviderOrder: Schema.NullOr(Schema.Array(Schema.String)),
  escalationReasoningEffort: Schema.NullOr(ReasoningEffortSchema),
  allowProviderFallbacks: Schema.Boolean,
  embeddingModel: Schema.NullOr(Schema.String),
  judge: Schema.NullOr(GroupingJudgeIdentitySchema),
  thresholds: Schema.Struct({
    accept: Schema.Number,
    margin: Schema.Number,
    escalationConfidence: Schema.Number,
  }),
  caps: Schema.Struct({ maxGroups: Schema.Int, maxFolds: Schema.Int }),
});

export type GroupingRunIdentity = typeof GroupingRunIdentitySchema.Type;

export const GroupingGateCheckSchema = Schema.Struct({
  size: Schema.Int,
  pass: GroupingPassSchema,
  gate: Schema.String,
  bound: Schema.Literal("atLeast", "atMost"),
  threshold: Schema.Number,
  measured: Schema.Number,
  passed: Schema.Boolean,
});

export type GroupingGateCheck = typeof GroupingGateCheckSchema.Type;

export const GroupingArtifactHeaderSchema = Schema.Struct({
  mode: Schema.Literal("slack-grouping-run"),
  createdAt: Schema.String,
  identity: GroupingRunIdentitySchema,
  summary: Schema.Array(GroupingSummaryRowSchema),
  gates: Schema.Array(GroupingGateCheckSchema),
});

export type GroupingArtifactHeader = typeof GroupingArtifactHeaderSchema.Type;

export interface GroupingRunArtifact extends GroupingArtifactHeader {
  readonly workspaces: ReadonlyArray<GroupingWorkspaceReport>;
  readonly failures: ReadonlyArray<GroupingFailure>;
}
