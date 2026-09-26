import type { ContextFixtureResult } from "#evals/links/context/corpus";
import type { LinkContextJudgement } from "#evals/links/judge/semantic";
import type { LinkEvalCostCap } from "#evals/links/runs/costCap";
import type { ContextFixture } from "#evals/links/types";
import type { EvalProgress } from "#evals/progress";
import { FileSystem, Path } from "@effect/platform";
import { Array, Effect, Either, Option } from "effect";
import {
  contextCorpusHash,
  contextOutcomeCompleted,
  LINK_CONTEXT_METRIC_VERSION,
  readContextFixtures,
  selectContextFixtures,
  summarizeContextResults,
} from "#evals/links/context/corpus";
import { contextDecisionInput } from "#evals/links/context/fixtures";
import { scoreContextOutcome } from "#evals/links/context/scorers";
import {
  judgeContextLine,
  LINK_CONTEXT_JUDGE_PROMPT_VERSION,
  LINK_CONTEXT_NOT_GRADED,
  LinkContextJudge,
} from "#evals/links/judge/semantic";
import { ContextGenerationUsage, LINK_EVAL_NO_USAGE } from "#evals/links/runs/budget";
import {
  linkEvalCostCapUsd,
  makeLinkEvalCostCap,
  writeLinkEvalStop,
} from "#evals/links/runs/costCap";
import { LinksEvalError } from "#evals/links/types";
import { makeEvalProgress } from "#evals/progress";
import { referenceContextModel, referenceContextReasoning } from "#referenceContext/config";
import { REFERENCE_CONTEXT_PROMPT_VERSION } from "#referenceContext/contextualisePrompt";
import { decideReferenceContext } from "#referenceContext/pipeline";

interface ContextGradeOptions {
  readonly fixture: ContextFixture;
  readonly line: string | null;
  readonly quote: string | null;
}

export type ContextGrader<R> = (
  options: ContextGradeOptions,
) => Effect.Effect<LinkContextJudgement, never, R>;

interface ContextJudgeIdentity {
  readonly model: string;
  readonly promptVersion: string;
  readonly reasoningEffort: string;
}

export interface ContextGrading<R> {
  readonly grade: ContextGrader<R>;
  readonly judge: ContextJudgeIdentity | null;
}

export const UNGRADED: ContextGrading<never> = {
  grade: () => Effect.succeed(LINK_CONTEXT_NOT_GRADED),
  judge: null,
};

export const judgeGrading = Effect.map(
  LinkContextJudge,
  ({ model, reasoningEffort }): ContextGrading<LinkContextJudge> => ({
    grade: judgeContextLine,
    judge: { model, promptVersion: LINK_CONTEXT_JUDGE_PROMPT_VERSION, reasoningEffort },
  }),
);

interface RunContextFixtureOptions<R> {
  readonly costCap: LinkEvalCostCap;
  readonly fixture: ContextFixture;
  readonly grade: ContextGrader<R>;
  readonly progress: EvalProgress;
}

const runContextFixture = Effect.fn("evals.links.context.fixture")(function* <R>({
  costCap,
  fixture,
  grade,
  progress,
}: RunContextFixtureOptions<R>) {
  const recorder = yield* ContextGenerationUsage;

  const outcome = yield* decideReferenceContext(yield* contextDecisionInput(fixture));
  const tokens = yield* recorder.take(fixture.name);
  const judgement = yield* grade({ fixture, line: outcome.line, quote: outcome.quote });
  const usage =
    outcome.decidedBy === "model"
      ? {
          calls: 1,
          costUsd: outcome.costUsd,
          inputTokens: null,
          outputTokens: null,
          reasoningTokens: null,
          cachedInputTokens: null,
          ...Option.getOrUndefined(tokens),
        }
      : LINK_EVAL_NO_USAGE;

  yield* costCap.record((usage.costUsd ?? 0) + (judgement.usage.costUsd ?? 0));
  yield* progress.step(`${fixture.name} ${outcome.status}`);

  return {
    fixture: fixture.name,
    critical: fixture.expectation.critical,
    completed: contextOutcomeCompleted(outcome),
    decidedBy: outcome.decidedBy,
    status: outcome.status,
    reason: outcome.reason,
    line: outcome.line,
    quote: outcome.quote,
    quoteSource: outcome.quoteSource,
    memoryKey: outcome.memoryKey,
    model: outcome.model,
    wire: outcome.wire,
    latencyMs: outcome.latencyMs,
    usage,
    evaluation: scoreContextOutcome({ fixture, outcome }),
    judgement,
  } satisfies ContextFixtureResult;
});

export interface ExecuteContextFixturesOptions<R> {
  readonly concurrency: number;
  readonly costCap: LinkEvalCostCap;
  readonly fixtures: ReadonlyArray<ContextFixture>;
  readonly grade: ContextGrader<R>;
  readonly progressScope: string;
}

export const executeContextFixtures = Effect.fn("evals.links.context.execute")(function* <R>({
  concurrency,
  costCap,
  fixtures,
  grade,
  progressScope,
}: ExecuteContextFixturesOptions<R>) {
  const progress = yield* makeEvalProgress(progressScope, fixtures.length);

  const outcomes = yield* Effect.forEach(
    fixtures,
    (fixture) =>
      costCap.stop.pipe(
        Effect.flatMap(
          Option.match({
            onSome: () =>
              Effect.succeed<Either.Either<ContextFixtureResult, string>>(
                Either.left(fixture.name),
              ),
            onNone: () =>
              runContextFixture({ costCap, fixture, grade, progress }).pipe(
                Effect.map(Either.right<ContextFixtureResult>),
              ),
          }),
        ),
      ),
    { concurrency },
  );

  return { results: Array.getRights(outcomes), skipped: Array.getLefts(outcomes) };
});

export interface ContextRunIdentityOptions {
  readonly codeRevision: string | null;
  readonly concurrency: number;
  readonly fixtures: ReadonlyArray<ContextFixture>;
  readonly judge: ContextJudgeIdentity | null;
  readonly runCount: number;
}

export const contextRunIdentity = Effect.fn("evals.links.context.identity")(function* ({
  codeRevision,
  concurrency,
  fixtures,
  judge,
  runCount,
}: ContextRunIdentityOptions) {
  const model = yield* referenceContextModel;
  const reasoning = yield* referenceContextReasoning;

  return {
    promptVersion: REFERENCE_CONTEXT_PROMPT_VERSION,
    model,
    reasoning,
    corpusHash: contextCorpusHash(fixtures),
    metricVersion: LINK_CONTEXT_METRIC_VERSION,
    codeRevision,
    concurrency,
    runCount,
    selectedFixtureNames: Array.map(fixtures, ({ name }) => name),
    judge,
  };
});

interface FinishContextRunOptions<A> {
  readonly artifact: A;
  readonly costCap: LinkEvalCostCap;
  readonly out: string;
  readonly skipped: ReadonlyArray<string>;
}

export const finishContextRun = Effect.fn("evals.links.context.finish")(function* <A>({
  artifact,
  costCap,
  out,
  skipped,
}: FinishContextRunOptions<A>) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const directory = path.dirname(out);
  const stopped = yield* costCap.stopped;

  yield* fileSystem.makeDirectory(directory, { recursive: true });
  yield* fileSystem.writeFileString(out, `${JSON.stringify(artifact, null, 2)}\n`);

  if (Option.isSome(stopped)) {
    const written = yield* writeLinkEvalStop({
      cap: costCap,
      directory,
      reason: stopped.value,
      skipped,
    });

    return yield* new LinksEvalError({
      message: `stopped before ${skipped.length} fixtures and wrote ${written.path}: ${stopped.value}`,
    });
  }

  return artifact;
});

export interface RunContextCorpusOptions {
  readonly codeRevision: string | null;
  readonly concurrency: number;
  readonly directory: string;
  readonly only?: ReadonlyArray<string>;
  readonly out: string;
}

interface RunContextCorpusWithOptions<R> extends RunContextCorpusOptions {
  readonly grading: ContextGrading<R>;
  readonly mode: "context-corpus" | "context-corpus-graded";
}

const runContextCorpusWith = Effect.fn("evals.links.context.corpus")(function* <R>({
  codeRevision,
  concurrency,
  directory,
  grading,
  mode,
  only = [],
  out,
}: RunContextCorpusWithOptions<R>) {
  const fixtures = selectContextFixtures({
    fixtures: yield* readContextFixtures(directory),
    only,
  });
  const costCap = yield* makeLinkEvalCostCap(yield* linkEvalCostCapUsd);
  const identity = yield* contextRunIdentity({
    codeRevision,
    concurrency,
    fixtures,
    judge: grading.judge,
    runCount: 1,
  });
  const { results, skipped } = yield* executeContextFixtures({
    concurrency,
    costCap,
    fixtures,
    grade: grading.grade,
    progressScope: mode,
  });
  const summary = summarizeContextResults({ fixtures, results });
  const totals = yield* costCap.totals;

  return yield* finishContextRun({
    artifact: {
      mode,
      identity,
      integrity: {
        ...summary.integrity,
        judge: grading.judge === null ? null : summary.judge.integrity,
        skipped,
        costCapUsd: costCap.capUsd,
        spentUsd: totals.costUsd,
      },
      summary,
      fixtures: results,
    },
    costCap,
    out,
    skipped,
  });
});

export const runContextCorpus = (options: RunContextCorpusOptions) =>
  runContextCorpusWith({ ...options, grading: UNGRADED, mode: "context-corpus" });

export const runContextCorpusGraded = (options: RunContextCorpusOptions) =>
  Effect.flatMap(judgeGrading, (grading) =>
    runContextCorpusWith({ ...options, grading, mode: "context-corpus-graded" }),
  );
