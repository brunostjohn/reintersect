import type { SnapshotChannel } from "@reintersect/slack-export";
import { SlackCircleProposalSchema } from "@reintersect/slack-export/proposal";
import { Schema } from "effect";

export interface SlackEvalChannel extends SnapshotChannel {
  readonly newestMessageAt?: Date | null;
}

export interface SlackEvalFixture {
  readonly workspaceName: string;
  readonly description: string;
  readonly channels: ReadonlyArray<SlackEvalChannel>;
}

export interface NamedSlackEvalFixture {
  readonly name: string;
  readonly fixture: SlackEvalFixture;
}

export interface SlackFixtureIntegrity {
  readonly channels: number;
  readonly candidates: number;
  readonly overflow: number;
  readonly deterministicSkips: number;
  readonly foldHints: number;
  readonly genericSocial: number;
  readonly topicalSocial: number;
}

export interface SlackProposalIntegrity extends SlackFixtureIntegrity {
  readonly rawGroups: number;
  readonly rawAssigned: number;
  readonly rawUnknownIds: number;
  readonly rawDuplicateIds: number;
  readonly rawFolds: number;
  readonly groups: number;
  readonly folds: number;
  readonly skipped: number;
  readonly assigned: number;
}

export type SlackProposalCheck =
  | "schemaValid"
  | "everyChannelOnce"
  | "generalIsGeneral"
  | "archivedSkipped"
  | "ephemeralFolded"
  | "archivedIncidentsFolded"
  | "foldTargetsEngineering"
  | "longProjectsGrouped"
  | "liveChannelsNotFolded"
  | "genericSocialMerged"
  | "topicalSocialApart"
  | "socialKept"
  | "uniqueNames";

export type SlackProposalChecks = Readonly<Record<SlackProposalCheck, boolean>>;

export interface SlackProposalScore {
  readonly fixture: string;
  readonly integrity: SlackProposalIntegrity;
  readonly checks: SlackProposalChecks;
  readonly passed: number;
  readonly total: number;
}

export const SlackProposalRunResultSchema = Schema.Struct({
  fixture: Schema.String,
  run: Schema.Int,
  source: Schema.Literal("model", "empty"),
  model: Schema.NullOr(Schema.String),
  costUsd: Schema.NullOr(Schema.Number),
  proposal: SlackCircleProposalSchema,
});

export type SlackProposalRunResult = typeof SlackProposalRunResultSchema.Type;

export const SlackProposalRunFailureSchema = Schema.Struct({
  fixture: Schema.String,
  run: Schema.Int,
  error: Schema.String,
});

export type SlackProposalRunFailure = typeof SlackProposalRunFailureSchema.Type;

export const SlackProposalRunArtifactSchema = Schema.Struct({
  mode: Schema.Literal("run"),
  createdAt: Schema.String,
  promptVersion: Schema.String,
  runs: Schema.Int,
  results: Schema.Array(SlackProposalRunResultSchema),
  failures: Schema.Array(SlackProposalRunFailureSchema),
});

export type SlackProposalRunArtifact = typeof SlackProposalRunArtifactSchema.Type;

export const TitleVoiceInputSchema = Schema.Struct({
  authorName: Schema.NonEmptyString,
  channelName: Schema.NonEmptyString,
  firstMessage: Schema.NonEmptyString,
  replies: Schema.Array(
    Schema.Struct({ from: Schema.NonEmptyString, byAuthor: Schema.Boolean, text: Schema.String }),
  ),
  voiceSample: Schema.Array(Schema.NonEmptyString),
});

export const SlackTitleFixtureSchema = Schema.Struct({
  description: Schema.String,
  input: TitleVoiceInputSchema,
  referenceTitle: Schema.NonEmptyString,
});

export type SlackTitleFixture = typeof SlackTitleFixtureSchema.Type;

export interface NamedSlackTitleFixture {
  readonly name: string;
  readonly fixture: SlackTitleFixture;
}

export const SlackTitleRunResultSchema = Schema.Struct({
  fixture: Schema.String,
  run: Schema.Int,
  model: Schema.String,
  attempts: Schema.Int,
  firstViolations: Schema.Array(Schema.String),
  candidate: Schema.String,
  accepted: Schema.Boolean,
});

export type SlackTitleRunResult = typeof SlackTitleRunResultSchema.Type;

export const SlackTitleRunArtifactSchema = Schema.Struct({
  mode: Schema.Literal("titles-run"),
  createdAt: Schema.String,
  promptVersion: Schema.String,
  runs: Schema.Int,
  results: Schema.Array(SlackTitleRunResultSchema),
  failures: Schema.Array(SlackProposalRunFailureSchema),
});

export type SlackTitleRunArtifact = typeof SlackTitleRunArtifactSchema.Type;

export type SlackTitleCheck =
  | "withinLength"
  | "noTrailingPeriod"
  | "noQuotes"
  | "casingMatches"
  | "passesPostCheck";
