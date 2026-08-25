import { Path } from "@effect/platform";
import { Array, Clock, Effect, Schema } from "effect";
import { combineDecisionModelUsage } from "#decisions/modelUsage";
import { readJsonFixture } from "#evals/corpus";
import { DECISION_EVAL_PROFILES } from "#evals/decisions/runs/profiles";

const BaselineUsageSchema = Schema.Struct({
  calls: Schema.Number,
  costUsd: Schema.NullOr(Schema.Number),
  inputTokens: Schema.NullOr(Schema.Number),
  outputTokens: Schema.NullOr(Schema.Number),
  totalTokens: Schema.NullOr(Schema.Number),
  reasoningTokens: Schema.NullOr(Schema.Number),
  cachedInputTokens: Schema.NullOr(Schema.Number),
});

const BaselineFixtureSchema = Schema.Struct({
  fixture: Schema.String,
  runs: Schema.Number,
  passes: Schema.Number,
  alwaysPassed: Schema.Boolean,
  meanScore: Schema.Number,
  worstScore: Schema.Number,
  repairAttempts: Schema.Number,
  invalid: Schema.Number,
  failed: Schema.Number,
  failedAssertionLabels: Schema.Array(Schema.String),
});

const IntegrityBucketSchema = Schema.Record({ key: Schema.String, value: Schema.Number });

const BaselineIntegritySchema = Schema.Struct({
  runs: Schema.Number,
  criticalFreeRate: Schema.Number,
  worstFixtureCriticalCount: Schema.Number,
  critical: IntegrityBucketSchema,
  coverage: IntegrityBucketSchema,
  enrichment: IntegrityBucketSchema,
  informational: IntegrityBucketSchema,
});

const BaselineGraphRunSchema = Schema.Struct({
  run: Schema.Number,
  judgeFailures: Schema.Number,
  missingResults: Schema.Number,
  extractionFailures: Schema.Number,
  invalidOutputs: Schema.Number,
  falseInsufficients: Schema.Number,
  judgeAttempts: Schema.optional(Schema.Number),
  judgeUnaccountedUsageCalls: Schema.optional(Schema.Number),
  judgeUsage: BaselineUsageSchema,
});

const StoredBaselineGraphSchema = Schema.Struct({
  judgedRuns: Schema.Number,
  judgeModel: Schema.NullOr(Schema.String),
  judgePromptVersion: Schema.NullOr(Schema.String),
  judgeReasoningEffort: Schema.NullOr(Schema.String),
  integrity: Schema.NullOr(BaselineIntegritySchema),
  mean: Schema.Record({ key: Schema.String, value: Schema.Number }),
  worst: Schema.Record({ key: Schema.String, value: Schema.Number }),
  spread: Schema.Record({ key: Schema.String, value: Schema.Number }),
  perRun: Schema.Array(BaselineGraphRunSchema),
});

const BaselineSummarySchema = Schema.Struct({
  runs: Schema.Number,
  fixtures: Schema.Number,
  extractionPromptVersion: Schema.String,
  extractionModel: Schema.NullOr(Schema.String),
  extractionReasoningEffort: Schema.NullOr(Schema.String),
  graph: Schema.NullOr(StoredBaselineGraphSchema),
  meanScore: Schema.Number,
  worstRunScore: Schema.Number,
  meanCriticalScore: Schema.Number,
  worstRunCriticalScore: Schema.Number,
  fixturesAlwaysPassed: Schema.Number,
  repairAttempts: Schema.Number,
  repairRate: Schema.Number,
  invalid: Schema.Number,
  failed: Schema.Number,
  judgeRunFailures: Schema.Number,
  meanElapsedMs: Schema.Number,
  usage: BaselineUsageSchema,
});

const StoredProfileArtifactSchema = Schema.Struct({
  profile: Schema.String,
  selectedFixtureNames: Schema.Array(Schema.String),
  corpusHash: Schema.String,
  concurrency: Schema.Number,
  metricVersion: Schema.String,
  extractionSchemaVersion: Schema.String,
  retryPolicyVersion: Schema.String,
  runCount: Schema.Number,
  graphGrading: Schema.Boolean,
  extractionPromptVersion: Schema.String,
  extractionModel: Schema.String,
  extractionReasoningEffort: Schema.String,
  judgePromptVersion: Schema.NullOr(Schema.String),
  judgeModel: Schema.NullOr(Schema.String),
  judgeReasoningEffort: Schema.NullOr(Schema.String),
  summary: BaselineSummarySchema,
  fixtures: Schema.Array(BaselineFixtureSchema),
});

export class DecisionBaselineRecordError extends Schema.TaggedError<DecisionBaselineRecordError>()(
  "DecisionBaselineRecordError",
  { message: Schema.String },
) {}

export interface DecisionBaselineCorpusIdentity {
  readonly hash: string;
  readonly fixtureNames: readonly string[];
}

interface RecordDecisionBaselineOptions {
  readonly artifactPath: string;
  readonly codeRevision: string;
  readonly currentCorpus: DecisionBaselineCorpusIdentity;
}

const sameOrderedValues = (left: readonly string[], right: readonly string[]) =>
  left.length === right.length && Array.every(left, (value, index) => value === right[index]);

const usageCompleteness = (hasAttemptAccounting: boolean, unaccountedUsageCalls: number | null) => {
  if (!hasAttemptAccounting) {
    return "minimum";
  }

  return unaccountedUsageCalls === 0 ? "complete" : "partial";
};

const highestGraphFailureCounts = (runs: ReadonlyArray<typeof BaselineGraphRunSchema.Type>) => ({
  judgeFailures: Math.max(...Array.map(runs, (run) => run.judgeFailures)),
  missingResults: Math.max(...Array.map(runs, (run) => run.missingResults)),
  extractionFailures: Math.max(...Array.map(runs, (run) => run.extractionFailures)),
  invalidOutputs: Math.max(...Array.map(runs, (run) => run.invalidOutputs)),
  falseInsufficients: Math.max(...Array.map(runs, (run) => run.falseInsufficients)),
});

type StoredProfileArtifact = typeof StoredProfileArtifactSchema.Type;

const issueUnless = (valid: boolean, message: string) =>
  valid ? Array.empty<string>() : [message];

const extractionMetadataMatches = (artifact: StoredProfileArtifact) =>
  artifact.extractionPromptVersion === artifact.summary.extractionPromptVersion &&
  artifact.extractionModel === artifact.summary.extractionModel &&
  artifact.extractionReasoningEffort === artifact.summary.extractionReasoningEffort;

const graphValidationIssues = (artifact: StoredProfileArtifact) => {
  const { graph } = artifact.summary;

  if (graph === null) {
    return ["graph summary is missing"];
  }

  const expectedRunNumbers = Array.map(Array.range(1, artifact.runCount), String);
  const graphRunNumbers = Array.map(graph.perRun, (run) => String(run.run));
  const judgeMetadataMatches =
    artifact.judgePromptVersion === graph.judgePromptVersion &&
    artifact.judgeModel === graph.judgeModel &&
    artifact.judgeReasoningEffort === graph.judgeReasoningEffort;

  return Array.flatten([
    issueUnless(
      graph.judgedRuns === artifact.runCount,
      "judged run count does not match artifact run count",
    ),
    issueUnless(
      graph.perRun.length === artifact.runCount,
      "per-run graph summaries do not contain every run",
    ),
    issueUnless(
      sameOrderedValues(expectedRunNumbers, graphRunNumbers),
      "per-run graph summaries are not ordered and complete",
    ),
    issueUnless(
      judgeMetadataMatches,
      "judge metadata is inconsistent between artifact and graph summary",
    ),
  ]);
};

const validationIssues = (
  artifact: StoredProfileArtifact,
  currentCorpus: DecisionBaselineCorpusIdentity,
) => {
  const expectedRuns = DECISION_EVAL_PROFILES.baseline.runs;
  const fixtureNames = Array.map(artifact.fixtures, (fixture) => fixture.fixture);

  return Array.flatten([
    issueUnless(
      artifact.profile === "baseline",
      `profile must be baseline, received ${artifact.profile}`,
    ),
    issueUnless(artifact.graphGrading, "graph grading must be enabled"),
    issueUnless(
      artifact.runCount === expectedRuns,
      `runCount must be ${expectedRuns}, received ${artifact.runCount}`,
    ),
    issueUnless(
      artifact.summary.runs === artifact.runCount,
      "summary run count does not match artifact run count",
    ),
    issueUnless(
      artifact.summary.fixtures === artifact.selectedFixtureNames.length,
      "summary fixture count does not match selected fixture names",
    ),
    issueUnless(
      Array.dedupe(artifact.selectedFixtureNames).length === artifact.selectedFixtureNames.length,
      "selected fixture names contain duplicates",
    ),
    issueUnless(
      sameOrderedValues(artifact.selectedFixtureNames, fixtureNames),
      "fixture summaries do not exactly match the selected fixture set",
    ),
    issueUnless(
      sameOrderedValues(artifact.selectedFixtureNames, currentCorpus.fixtureNames),
      "selected fixture set does not exactly match the current corpus",
    ),
    issueUnless(
      artifact.corpusHash === currentCorpus.hash,
      "artifact corpus hash does not match the current corpus",
    ),
    issueUnless(
      Array.every(artifact.fixtures, (fixture) => fixture.runs === artifact.runCount),
      "every fixture summary must contain every run",
    ),
    issueUnless(
      extractionMetadataMatches(artifact),
      "extraction metadata is inconsistent between artifact and summary",
    ),
    issueUnless(artifact.summary.judgeRunFailures === 0, "judge run failures must be zero"),
    graphValidationIssues(artifact),
  ]);
};

export const recordDecisionBaseline = Effect.fn("evals.decisions.recordBaseline")(function* ({
  artifactPath,
  codeRevision,
  currentCorpus,
}: RecordDecisionBaselineOptions) {
  const path = yield* Path.Path;

  const artifact = yield* readJsonFixture(artifactPath, StoredProfileArtifactSchema);
  const issues = validationIssues(artifact, currentCorpus);

  if (!/^[a-f0-9]{40}$/.test(codeRevision)) {
    return yield* new DecisionBaselineRecordError({
      message: `Code revision must be a full 40-character Git SHA; received "${codeRevision}"`,
    });
  }
  if (Array.isNonEmptyReadonlyArray(issues)) {
    return yield* new DecisionBaselineRecordError({
      message: `Baseline artifact failed integrity validation: ${Array.join(issues, "; ")}`,
    });
  }

  const { graph } = artifact.summary;
  if (graph === null) {
    return yield* new DecisionBaselineRecordError({ message: "Graph summary is missing" });
  }

  const judgeUsage = combineDecisionModelUsage(Array.map(graph.perRun, (run) => run.judgeUsage));
  const hasAttemptAccounting = Array.every(
    graph.perRun,
    (run) => run.judgeAttempts !== undefined && run.judgeUnaccountedUsageCalls !== undefined,
  );
  const judgeAttempts = hasAttemptAccounting
    ? Array.reduce(graph.perRun, 0, (total, run) => total + (run.judgeAttempts ?? 0))
    : null;
  const judgeUnaccountedUsageCalls = hasAttemptAccounting
    ? Array.reduce(graph.perRun, 0, (total, run) => total + (run.judgeUnaccountedUsageCalls ?? 0))
    : null;
  const judgeUsageCompleteness = usageCompleteness(
    hasAttemptAccounting,
    judgeUnaccountedUsageCalls,
  );
  const knownTotalUsage = combineDecisionModelUsage([artifact.summary.usage, judgeUsage]);
  const { graph: _storedGraph, usage: extractionUsage, ...summary } = artifact.summary;
  const { perRun: _perRun, ...graphSummary } = graph;
  const recordedAtMs = yield* Clock.currentTimeMillis;

  return {
    recordedAt: new Date(recordedAtMs).toISOString(),
    sourceArtifact: path.basename(artifactPath),
    identity: {
      codeRevision,
      corpusHash: currentCorpus.hash,
      metricVersion: artifact.metricVersion,
      concurrency: artifact.concurrency,
      extraction: {
        schemaVersion: artifact.extractionSchemaVersion,
        promptVersion: artifact.extractionPromptVersion,
        model: artifact.extractionModel,
        reasoningEffort: artifact.extractionReasoningEffort,
        retryPolicyVersion: artifact.retryPolicyVersion,
      },
      judge: {
        promptVersion: artifact.judgePromptVersion,
        model: artifact.judgeModel,
        reasoningEffort: artifact.judgeReasoningEffort,
      },
    },
    profile: artifact.profile,
    runCount: artifact.runCount,
    graphGrading: artifact.graphGrading,
    selectedFixtureNames: artifact.selectedFixtureNames,
    summary: {
      ...summary,
      graph: {
        ...graphSummary,
        worst: {
          ...graphSummary.worst,
          ...highestGraphFailureCounts(graph.perRun),
        },
        judgeUsage,
      },
    },
    usage: {
      extraction: extractionUsage,
      judge: judgeUsage,
      knownTotal: knownTotalUsage,
      judgeAttempts,
      judgeUnaccountedUsageCalls,
      judgeUsageCompleteness,
    },
    fixtures: artifact.fixtures,
  };
});
