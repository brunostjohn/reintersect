import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { Option } from "effect";
import type { BackfillCommand } from "#evals/structuring/backfill/types";
import type { IrcSplit } from "#evals/structuring/irc/manifest";
import type { LaneCommand } from "#evals/structuring/lanes/types";
import type { PromiseCommand } from "#evals/structuring/promise/types";
import type { ReplayCommand } from "#evals/structuring/replay/types";
import { Schema } from "effect";
import { WeightOverrideSchema } from "#evals/structuring/assign/overrides";

export type StructuringCorpus = "fixtures" | "interleave" | "irc";

export interface CorpusSelection {
  readonly corpus: StructuringCorpus;
  readonly split: IrcSplit;
}

export type AssignPipeline = "frontier" | "cascade";

export type AssignPipelineChoice = AssignPipeline | "both";

export interface AssignRunOptions extends CorpusSelection {
  readonly pipeline: AssignPipelineChoice;
  readonly offline: boolean;
  readonly allowPaid: boolean;
  readonly weights: Option.Option<string>;
  readonly out: Option.Option<string>;
  readonly scorerDirectory: string;
  readonly parity: boolean;
  readonly scripts: ReadonlyArray<string>;
}

export interface TuneScorerOptions extends CorpusSelection {
  readonly maxEscalation: number;
  readonly out: Option.Option<string>;
  readonly closedLoop: boolean;
  readonly trainFiles: number;
  readonly sweeps: number;
}

export type CardTask = "status" | "settled" | "cards" | "relay";

export type CardTaskPipeline = "rules" | "frontier";

export interface CardTaskRunOptions {
  readonly task: CardTask;
  readonly pipeline: CardTaskPipeline;
  readonly allowPaid: boolean;
  readonly out: Option.Option<string>;
}

export type RescoredCardTask = "status" | "settled";

export interface CardTaskRescoreOptions {
  readonly task: RescoredCardTask;
  readonly path: string;
}

export interface IrcImportOptions {
  readonly splits: ReadonlyArray<IrcSplit>;
  readonly force: boolean;
}

export interface ShadowReportScope {
  readonly until: Option.Option<string>;
  readonly teamId: Option.Option<string>;
  readonly organizationId: Option.Option<string>;
}

export interface ShadowReportOptions extends ShadowReportScope {
  readonly since: Option.Option<string>;
  readonly out: Option.Option<string>;
}

export interface ShadowReportWindow extends ShadowReportScope {
  readonly since: string;
}

export type StructuringCommand =
  | { readonly _tag: "validate" }
  | { readonly _tag: "assignRun"; readonly options: AssignRunOptions }
  | { readonly _tag: "tuneScorer"; readonly options: TuneScorerOptions }
  | { readonly _tag: "ircImport"; readonly options: IrcImportOptions }
  | { readonly _tag: "cardTaskRun"; readonly options: CardTaskRunOptions }
  | { readonly _tag: "cardTaskRescore"; readonly options: CardTaskRescoreOptions }
  | { readonly _tag: "shadowReport"; readonly options: ShadowReportOptions }
  | BackfillCommand
  | PromiseCommand
  | LaneCommand
  | ReplayCommand;

export const WeightSettingSchema = Schema.Struct({
  similarity: Schema.Number,
  context: Schema.Number,
  retrieval: Schema.Number,
  newBias: Schema.Number,
  smalltalkBias: Schema.Number,
});

export const ThresholdsSchema = Schema.Struct({
  accept: Schema.Number,
  margin: Schema.Number,
  provisional: Schema.Number,
});

export const TuneArtifactSchema = Schema.Struct({
  mode: Schema.Literal("structuring-tune-scorer"),
  best: Schema.NullOr(
    Schema.Struct({
      setting: WeightSettingSchema,
      thresholds: ThresholdsSchema,
      overrides: Schema.optionalWith(Schema.Array(WeightOverrideSchema), { default: () => [] }),
    }),
  ),
});

export type TuneArtifact = typeof TuneArtifactSchema.Type;

export interface RetrievalRow {
  readonly streamId: string;
  readonly messageId: string;
  readonly candidateIds: ReadonlyArray<string>;
  readonly retrievedIds?: ReadonlyArray<string>;
}

export interface ScorerStream {
  readonly streamId: string;
  readonly corpus: string;
  readonly split: "train" | "dev" | "test";
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly scoredFrom: number;
  readonly gold: Readonly<Record<string, string>>;
  readonly people: Readonly<Record<string, string>>;
}

export interface StreamPrediction {
  readonly streamId: string;
  readonly system: string;
  readonly assignments: Readonly<Record<string, string>>;
}

export type PlacementLogRole = "primary" | "shadow";

export interface ShadowPlacementRow {
  readonly id: string;
  readonly teamId: string;
  readonly messageId: string;
  readonly messageAtMs: number;
  readonly requestKey: string;
  readonly pass: string;
  readonly role: PlacementLogRole;
  readonly pipeline: string;
  readonly provider: string;
  readonly source: string;
  readonly chosen: string | null;
  readonly chosenNew: boolean;
  readonly provisional: boolean;
  readonly outcome: string;
  readonly batchPosition: number | null;
  readonly latencyMs: number | null;
  readonly costUsd: number | null;
  readonly atMs: number;
}

export interface ShadowCorrectionRow {
  readonly kind: string;
  readonly messages: number;
}

export type ShadowLabeller = (row: ShadowPlacementRow) => Option.Option<string>;
