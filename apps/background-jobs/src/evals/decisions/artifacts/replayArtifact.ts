import type { DecisionExtraction } from "@reintersect/decisions";
import type { DecisionModelUsage } from "#decisions/modelUsage";
import { DecisionExtractionWireSchema } from "@reintersect/decisions";
import { Schema } from "effect";

const StoredRepairSchema = Schema.Struct({
  wire: DecisionExtractionWireSchema,
  validationError: Schema.optional(Schema.String),
  error: Schema.optional(Schema.String),
});

const StoredResultSchema = Schema.Struct({
  fixture: Schema.String,
  status: Schema.Literal("completed", "invalid", "failed"),
  model: Schema.optional(Schema.String),
  reasoningEffort: Schema.optional(Schema.String),
  promptVersion: Schema.optional(Schema.String),
  initialWire: Schema.optional(DecisionExtractionWireSchema),
  repair: Schema.optional(Schema.NullOr(StoredRepairSchema)),
  elapsedMs: Schema.optional(Schema.Number),
});

export const StoredExtractionRunSchema = Schema.Struct({
  mode: Schema.optional(Schema.String),
  profile: Schema.optional(Schema.String),
  selectedFixtureNames: Schema.optional(Schema.Array(Schema.String)),
  runCount: Schema.optional(Schema.Number),
  graphGrading: Schema.optional(Schema.Boolean),
  extractionPromptVersion: Schema.optional(Schema.String),
  extractionModel: Schema.optional(Schema.String),
  extractionReasoningEffort: Schema.optional(Schema.String),
  judgePromptVersion: Schema.optional(Schema.NullOr(Schema.String)),
  judgeModel: Schema.optional(Schema.NullOr(Schema.String)),
  judgeReasoningEffort: Schema.optional(Schema.NullOr(Schema.String)),
  summary: Schema.optional(
    Schema.Struct({
      extractionPromptVersion: Schema.optional(Schema.String),
      extractionModel: Schema.optional(Schema.String),
      extractionReasoningEffort: Schema.optional(Schema.String),
    }),
  ),
  results: Schema.Array(StoredResultSchema),
});

export type StoredExtractionRun = typeof StoredExtractionRunSchema.Type;
export type StoredExtractionResult = StoredExtractionRun["results"][number];

export interface ReplayEvaluation {
  readonly passed: number;
  readonly total: number;
  readonly score: number;
  readonly criticalPassed: number;
  readonly criticalTotal: number;
  readonly fixturePassed: boolean;
}

export interface ReplayResult {
  readonly fixture: string;
  readonly status: "completed" | "invalid" | "failed";
  readonly elapsedMs: 0;
  readonly model: string | null;
  readonly promptVersion: string;
  readonly usage: DecisionModelUsage;
  readonly evaluation: ReplayEvaluation;
  readonly wireSource?: "initial" | "repair";
  readonly extraction?: DecisionExtraction;
  readonly error?: string;
}

export interface ReplayMismatches {
  readonly fixtures: {
    readonly missingInSource: readonly string[];
    readonly missingInCurrent: readonly string[];
    readonly extraInSource: readonly string[];
    readonly duplicateInSource: readonly string[];
  };
  readonly versions: {
    readonly sourceExtractionPromptVersions: readonly string[];
    readonly currentExtractionPromptVersion: string;
    readonly promptVersionMismatch: boolean;
  };
}

export interface ReplayDecisionExtractionRun {
  readonly mode: "replay";
  readonly sourceArtifactPath: string;
  readonly source: {
    readonly profile: string | null;
    readonly selectedFixtureNames: readonly string[] | null;
    readonly extractionPromptVersion: string | null;
    readonly extractionModel: string | null;
    readonly extractionReasoningEffort: string | null;
    readonly models: readonly string[];
  };
  readonly current: {
    readonly fixtureNames: readonly string[];
    readonly extractionPromptVersion: string;
  };
  readonly mismatches: ReplayMismatches;
  readonly diagnostic: {
    readonly modelCalls: 0;
    readonly fixtureSelectionComplete: boolean;
    readonly validatesCurrentDecoder: true;
    readonly validatesModelQuality: false;
    readonly validatesSemanticGraphCorrectness: false;
  };
  readonly summary: {
    readonly extractionPromptVersion: string;
    readonly fixtures: number;
    readonly completed: number;
    readonly invalid: number;
    readonly failed: number;
    readonly assertionsPassed: number;
    readonly assertionsTotal: number;
    readonly score: number;
    readonly criticalAssertionsPassed: number;
    readonly criticalAssertionsTotal: number;
    readonly criticalScore: number;
    readonly fixturesPassed: number;
    readonly macroScore: number;
    readonly elapsedMs: number;
    readonly usage: DecisionModelUsage;
  };
  readonly results: readonly ReplayResult[];
}
