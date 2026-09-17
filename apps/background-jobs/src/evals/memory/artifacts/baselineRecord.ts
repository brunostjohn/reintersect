import { EXTRACTION_PROMPT_VERSION } from "@reintersect/agent-memory";
import { Array, Clock, Effect, Schema } from "effect";
import {
  memoryEvalCorpusHash,
  readMemoryEvalFixtures,
} from "#evals/memory/extraction/fixtureBundles";
import { MEMORY_JUDGE_PROMPT_VERSION } from "#evals/memory/judge/semantic";
import { evaluateMemoryFixtureRuns, MEMORY_EVAL_BASELINE_RUNS } from "#evals/memory/runs/multiRun";

const MEMORY_EVAL_METRIC_VERSION = "2026-09-14.1";

const GIT_REVISION = /^[a-f0-9]{40}$/;

class MemoryBaselineRecordError extends Schema.TaggedError<MemoryBaselineRecordError>()(
  "MemoryBaselineRecordError",
  { message: Schema.String },
) {}

type MemoryCorpusRunsSummary = Effect.Effect.Success<ReturnType<typeof evaluateMemoryFixtureRuns>>;

const issueUnless = (valid: boolean, message: string) =>
  valid ? Array.empty<string>() : [message];

const baselineIssues = (aggregate: MemoryCorpusRunsSummary, runs: number) =>
  Array.flatten([
    issueUnless(aggregate.runCount === runs, `runCount must be ${runs}`),
    issueUnless(aggregate.summary.failed === 0, "every fixture must complete in every run"),
    issueUnless(aggregate.summary.judgeFailures === 0, "judge failures must be zero"),
    issueUnless(
      aggregate.judgeModel === null || aggregate.judgeModel !== aggregate.extractionModel,
      `the judge model must not be the extraction model ${aggregate.extractionModel}, or the run grades itself`,
    ),
    issueUnless(aggregate.summary.fallbacks === 0, "route fallbacks must be zero"),
    issueUnless(aggregate.summary.usageLimitFailures === 0, "usage limit failures must be zero"),
    issueUnless(
      Array.every(aggregate.fixtures, (fixture) => fixture.runs === runs),
      "every fixture summary must contain every run",
    ),
    issueUnless(
      aggregate.summary.fixtures === aggregate.selectedFixtureNames.length,
      "summary fixture count does not match the selected fixture set",
    ),
  ]);

export interface RecordMemoryBaselineOptions {
  readonly directory: string;
  readonly codeRevision: string;
  readonly runs?: number;
}

export const recordMemoryBaseline = Effect.fn("evals.memory.recordBaseline")(function* ({
  directory,
  codeRevision,
  runs = MEMORY_EVAL_BASELINE_RUNS,
}: RecordMemoryBaselineOptions) {
  if (!GIT_REVISION.test(codeRevision)) {
    return yield* new MemoryBaselineRecordError({
      message: `Code revision must be a full 40-character Git SHA; received "${codeRevision}"`,
    });
  }

  const fixtures = yield* readMemoryEvalFixtures(directory);
  const aggregate = yield* evaluateMemoryFixtureRuns({ fixtures, runs });
  const issues = baselineIssues(aggregate, runs);

  if (Array.isNonEmptyReadonlyArray(issues)) {
    return yield* new MemoryBaselineRecordError({
      message: `Baseline run failed integrity validation: ${Array.join(issues, "; ")}`,
    });
  }

  const recordedAtMs = yield* Clock.currentTimeMillis;

  return {
    recordedAt: new Date(recordedAtMs).toISOString(),
    identity: {
      codeRevision,
      corpusHash: memoryEvalCorpusHash(fixtures),
      metricVersion: MEMORY_EVAL_METRIC_VERSION,
      concurrency: aggregate.concurrency,
      extraction: {
        promptVersion: EXTRACTION_PROMPT_VERSION,
        model: aggregate.extractionModel,
        reasoningEffort: aggregate.extractionReasoningEffort,
        route: aggregate.extractionRoute,
        provider: aggregate.extractionProvider,
      },
      judge: {
        promptVersion: MEMORY_JUDGE_PROMPT_VERSION,
        model: aggregate.judgeModel,
        reasoningEffort: aggregate.judgeReasoningEffort,
      },
    },
    runCount: aggregate.runCount,
    selectedFixtureNames: aggregate.selectedFixtureNames,
    summary: aggregate.summary,
    perRun: aggregate.perRun,
    fixtures: aggregate.fixtures,
  };
});
