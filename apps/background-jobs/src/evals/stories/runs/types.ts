import type { Record } from "effect";
import { Schema } from "effect";
import { LeakHitSchema } from "#evals/stories/leaks/scan";
import { STORY_ROUTE_PROVIDERS } from "#evals/stories/routes/types";

export const STORY_RUN_PROVIDERS = [...STORY_ROUTE_PROVIDERS, "oracle"] as const;

export const StoryRunProviderSchema = Schema.Literal(...STORY_RUN_PROVIDERS);

export const StoryRunRouteSchema = Schema.Struct({
  provider: StoryRunProviderSchema,
  model: Schema.String,
  reasoning: Schema.String,
});

export type StoryRunRoute = typeof StoryRunRouteSchema.Type;

export const STORY_BAKE_OFF_STAGE_NAMES = ["themeJudge", "writer", "interactive", "leaks"] as const;

export const StoryRunStageSchema = Schema.Literal(...STORY_BAKE_OFF_STAGE_NAMES);

export type StoryRunStage = typeof StoryRunStageSchema.Type;

export const StoryRunGateSchema = Schema.Struct({
  gate: Schema.String,
  bound: Schema.Literal("atLeast", "atMost"),
  threshold: Schema.Number,
  measured: Schema.NullOr(Schema.Number),
  passed: Schema.Boolean,
});

export type StoryRunGate = typeof StoryRunGateSchema.Type;

export const StoryRunJudgeSchema = Schema.Struct({
  ...StoryRunRouteSchema.fields,
  promptVersion: Schema.String,
});

export const StoryRunIdentitySchema = Schema.Struct({
  suite: Schema.Literal("themes", "write", "longitudinal", "interactive", "leaks", "snapshot"),
  stage: StoryRunStageSchema,
  mode: Schema.Literal("live", "dryRun"),
  corpusVersion: Schema.String,
  seeds: Schema.Array(Schema.Number),
  runs: Schema.Number,
  provider: StoryRunProviderSchema,
  model: Schema.String,
  reasoning: Schema.String,
  promptVersion: Schema.String,
  judge: Schema.NullOr(StoryRunJudgeSchema),
  embeddingModel: Schema.NullOr(Schema.String),
  harnessVersion: Schema.String,
});

export type StoryRunIdentity = typeof StoryRunIdentitySchema.Type;

export const StoryRunSummarySchema = Schema.Struct({
  primaryLabel: Schema.String,
  primary: Schema.NullOr(Schema.Number),
  primaryWorst: Schema.NullOr(Schema.Number),
  latencyP50Ms: Schema.NullOr(Schema.Number),
  latencyP95Ms: Schema.NullOr(Schema.Number),
  costUsd: Schema.NullOr(Schema.Number),
  calls: Schema.Number,
  failedCalls: Schema.Number,
  fallbackCalls: Schema.Number,
  metrics: Schema.Record({ key: Schema.String, value: Schema.NullOr(Schema.Number) }),
});

export type StoryRunSummary = typeof StoryRunSummarySchema.Type;

export const StoryRunHeaderSchema = Schema.Struct({
  kind: Schema.Literal("stories-run"),
  createdAt: Schema.String,
  identity: StoryRunIdentitySchema,
  summary: StoryRunSummarySchema,
  gates: Schema.Array(StoryRunGateSchema),
  leaks: Schema.Array(LeakHitSchema),
});

export type StoryRunHeader = typeof StoryRunHeaderSchema.Type;

export interface StoryGateRule {
  readonly gate: string;
  readonly metric: string;
  readonly bound: StoryRunGate["bound"];
  readonly threshold: number;
}

export interface StoryCallRecord {
  readonly model: string;
  readonly latencyMs: number;
  readonly costUsd: number | null;
  readonly failed: boolean;
}

export class StoriesPaidRunRefusedError extends Schema.TaggedError<StoriesPaidRunRefusedError>()(
  "StoriesPaidRunRefusedError",
  { message: Schema.String },
) {}

export class StoriesGateFailedError extends Schema.TaggedError<StoriesGateFailedError>()(
  "StoriesGateFailedError",
  { artifactPath: Schema.String, failures: Schema.Array(Schema.String), message: Schema.String },
) {}

export type StoryMetricValues = Record.ReadonlyRecord<string, number | null>;
