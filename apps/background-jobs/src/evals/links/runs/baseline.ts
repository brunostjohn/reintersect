import { FileSystem, Path } from "@effect/platform";
import { Array, Clock, Effect } from "effect";
import { readContextFixtures } from "#evals/links/context/corpus";
import { contextRunIdentity, finishContextRun, judgeGrading } from "#evals/links/context/run";
import { linkEvalCostCapUsd, makeLinkEvalCostCap } from "#evals/links/runs/costCap";
import { executeContextRuns, LINK_CONTEXT_BASELINE_RUNS } from "#evals/links/runs/multiRun";
import { LinksEvalError } from "#evals/links/types";

export const GIT_REVISION = /^[a-f0-9]{40}$/;

const BASELINE_FILE = new URL("../baselines/context.json", import.meta.url);

type ContextRunsAggregate = Effect.Effect.Success<ReturnType<typeof executeContextRuns>>;

interface BaselineIssuesOptions {
  readonly aggregate: ContextRunsAggregate;
  readonly generationModel: string;
  readonly judgeModel: string | null;
}

const issueUnless = (valid: boolean, message: string) => (valid ? [] : [message]);

const baselineIssues = ({ aggregate, generationModel, judgeModel }: BaselineIssuesOptions) => [
  ...issueUnless(
    aggregate.runCount === LINK_CONTEXT_BASELINE_RUNS,
    `runCount must be ${LINK_CONTEXT_BASELINE_RUNS}`,
  ),
  ...issueUnless(aggregate.summary.failed === 0, "every fixture must complete in every run"),
  ...issueUnless(aggregate.summary.judgeFailures === 0, "judge failures must be zero"),
  ...issueUnless(aggregate.skipped.length === 0, "no fixture may be skipped by the cost cap"),
  ...issueUnless(
    judgeModel !== null && judgeModel !== generationModel,
    `the judge model must be set and differ from the generation model ${generationModel}`,
  ),
  ...issueUnless(
    Array.every(aggregate.fixtures, ({ runs }) => runs === LINK_CONTEXT_BASELINE_RUNS),
    "every fixture must appear in every run",
  ),
];

export interface RecordContextBaselineOptions {
  readonly codeRevision: string;
  readonly concurrency: number;
  readonly directory: string;
  readonly out: string;
}

export const recordContextBaseline = Effect.fn("evals.links.context.recordBaseline")(function* ({
  codeRevision,
  concurrency,
  directory,
  out,
}: RecordContextBaselineOptions) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const grading = yield* judgeGrading;

  if (!GIT_REVISION.test(codeRevision)) {
    return yield* new LinksEvalError({
      message: `Code revision must be a full 40-character Git SHA; received "${codeRevision}"`,
    });
  }

  const fixtures = yield* readContextFixtures(directory);
  const costCap = yield* makeLinkEvalCostCap(yield* linkEvalCostCapUsd);
  const identity = yield* contextRunIdentity({
    codeRevision,
    concurrency,
    fixtures,
    judge: grading.judge,
    runCount: LINK_CONTEXT_BASELINE_RUNS,
  });
  const aggregate = yield* executeContextRuns({
    concurrency,
    costCap,
    fixtures,
    grading,
    runs: LINK_CONTEXT_BASELINE_RUNS,
  });

  yield* finishContextRun({
    artifact: { mode: "record-baseline" as const, identity, ...aggregate },
    costCap,
    out,
    skipped: aggregate.skipped,
  });

  const issues = baselineIssues({
    aggregate,
    generationModel: identity.model,
    judgeModel: grading.judge?.model ?? null,
  });

  if (Array.isNonEmptyReadonlyArray(issues)) {
    return yield* new LinksEvalError({
      message: `Baseline run failed integrity validation: ${Array.join(issues, "; ")}`,
    });
  }

  const recordedAtMs = yield* Clock.currentTimeMillis;
  const baselinePath = yield* path.fromFileUrl(BASELINE_FILE);
  const record = {
    recordedAt: new Date(recordedAtMs).toISOString(),
    identity,
    runCount: aggregate.runCount,
    summary: aggregate.summary,
    perRun: aggregate.perRun,
    fixtures: aggregate.fixtures,
  };

  yield* fileSystem.writeFileString(baselinePath, `${JSON.stringify(record, null, 2)}\n`);

  return { baseline: baselinePath, record };
});
