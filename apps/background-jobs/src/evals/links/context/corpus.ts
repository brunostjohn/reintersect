import type { ContextEvaluation, ContextScorerName } from "#evals/links/context/scorers";
import type { JudgedContextFixture, LinkContextJudgement } from "#evals/links/judge/semantic";
import type { LinkEvalUsage } from "#evals/links/runs/budget";
import type { ContextFixture } from "#evals/links/types";
import type { ReferenceContextOutcome } from "#referenceContext/pipeline";
import { createHash } from "node:crypto";
import { FileSystem, Path } from "@effect/platform";
import { Array, Effect, Option, Order, pipe, type Schema } from "effect";
import { readJsonFixture, readNumberedFixtureDirectories } from "#evals/corpus";
import { summarizeContextJudge } from "#evals/links/judge/semantic";
import { combineLinkEvalUsage, LINK_EVAL_NO_USAGE } from "#evals/links/runs/budget";
import {
  ContextExpectationSchema,
  ContextGoldSchema,
  ContextMemorySchema,
  ContextRecordSchema,
  ContextThreadSchema,
} from "#evals/links/types";

const EMPTY_MEMORY = { memories: [], decisions: [] };

const readOptionalJson = Effect.fn("evals.links.context.readOptionalJson")(function* <A, I>(
  path: string,
  schema: Schema.Schema<A, I>,
) {
  const fileSystem = yield* FileSystem.FileSystem;

  return (yield* fileSystem.exists(path))
    ? Option.some(yield* readJsonFixture(path, schema))
    : Option.none<A>();
});

const readContextFixture = Effect.fn("evals.links.context.readFixture")(function* (
  directory: string,
  name: string,
) {
  const path = yield* Path.Path;

  const file = (fileName: string) => path.join(directory, fileName);

  return {
    name: name.replace(/\.json$/, ""),
    thread: yield* readJsonFixture(file("thread.json"), ContextThreadSchema),
    record: yield* readJsonFixture(file("record.json"), ContextRecordSchema),
    memory: Option.getOrElse(
      yield* readOptionalJson(file("memory.json"), ContextMemorySchema),
      () => EMPTY_MEMORY,
    ),
    expectation: yield* readJsonFixture(file("expectation.json"), ContextExpectationSchema),
    gold: Option.getOrNull(yield* readOptionalJson(file("gold.json"), ContextGoldSchema)),
  } satisfies ContextFixture;
});

export const readContextFixtures = Effect.fn("evals.links.context.readFixtures")(
  (directory: string) =>
    readNumberedFixtureDirectories(directory, readContextFixture).pipe(
      Effect.map(Array.map(({ value }) => value)),
    ),
);

export const contextCorpusHash = (fixtures: ReadonlyArray<ContextFixture>) =>
  createHash("sha256").update(JSON.stringify(fixtures)).digest("hex");

interface SelectContextFixturesOptions {
  readonly fixtures: ReadonlyArray<ContextFixture>;
  readonly only: ReadonlyArray<string>;
}

export const selectContextFixtures = ({ fixtures, only }: SelectContextFixturesOptions) =>
  Array.isEmptyReadonlyArray(only)
    ? fixtures
    : Array.filter(fixtures, ({ name }) =>
        Array.some(only, (prefix) => name === prefix || name.startsWith(`${prefix}-`)),
      );

export const LINK_CONTEXT_METRIC_VERSION = "2026-09-25.1";

const P95_RANK = 0.95;

const NOT_RUN: LinkContextJudgement = {
  status: "notJudged",
  reason: "the fixture did not run",
  usage: LINK_EVAL_NO_USAGE,
};

export interface ContextFixtureResult {
  readonly fixture: string;
  readonly critical: boolean;
  readonly completed: boolean;
  readonly decidedBy: ReferenceContextOutcome["decidedBy"];
  readonly status: ReferenceContextOutcome["status"];
  readonly reason: ReferenceContextOutcome["reason"];
  readonly line: string | null;
  readonly quote: string | null;
  readonly quoteSource: ReferenceContextOutcome["quoteSource"];
  readonly memoryKey: string | null;
  readonly model: string | null;
  readonly wire: ReferenceContextOutcome["wire"];
  readonly latencyMs: number | null;
  readonly usage: LinkEvalUsage;
  readonly evaluation: ContextEvaluation;
  readonly judgement: LinkContextJudgement;
}

const INFRASTRUCTURE_REASONS: ReadonlyArray<ReferenceContextOutcome["reason"]> = [
  "generation",
  "timeout",
];

export const contextOutcomeCompleted = ({ reason, status }: ReferenceContextOutcome) =>
  status !== "failed" || !Array.contains(INFRASTRUCTURE_REASONS, reason);

const latencyOf = (values: ReadonlyArray<number>) =>
  Array.match(Array.sort(values, Order.number), {
    onEmpty: () => ({ meanMs: null, p95Ms: null }),
    onNonEmpty: (sorted) => ({
      meanMs: Array.reduce(sorted, 0, (total, value) => total + value) / sorted.length,
      p95Ms: sorted[Math.ceil(sorted.length * P95_RANK) - 1],
    }),
  });

interface SummarizeContextResultsOptions {
  readonly fixtures: ReadonlyArray<ContextFixture>;
  readonly results: ReadonlyArray<ContextFixtureResult>;
}

export const summarizeContextResults = ({ fixtures, results }: SummarizeContextResultsOptions) => {
  const count = (predicate: (result: ContextFixtureResult) => boolean) =>
    Array.filter(results, predicate).length;
  const total = (read: (evaluation: ContextEvaluation) => number) =>
    Array.reduce(results, 0, (sum, result) => sum + read(result.evaluation));
  const modelDecided = Array.filter(results, ({ decidedBy }) => decidedBy === "model");
  const scorerNames = pipe(
    results,
    Array.flatMap(({ evaluation }) => Array.map(evaluation.scorers, ({ scorer }) => scorer)),
    Array.dedupe,
  );
  const scorerRate = (scorer: ContextScorerName) => {
    const entries = Array.flatMap(results, ({ evaluation }) =>
      Array.filter(evaluation.scorers, (entry) => entry.scorer === scorer),
    );

    return {
      scorer,
      passed: Array.filter(entries, ({ passed }) => passed).length,
      total: entries.length,
    };
  };
  const judged = Array.map(
    fixtures,
    (fixture): JudgedContextFixture =>
      Option.match(
        Array.findFirst(results, ({ fixture: name }) => name === fixture.name),
        {
          onNone: () => ({ fixture, completed: false, line: null, judgement: NOT_RUN }),
          onSome: ({ completed, judgement, line }) => ({ fixture, completed, judgement, line }),
        },
      ),
  );

  return {
    integrity: {
      selected: fixtures.length,
      scored: results.length,
      completed: count(({ completed }) => completed),
      failed: count(({ completed }) => !completed),
      gateDecided: count(({ decidedBy }) => decidedBy === "gate"),
      modelCalls: modelDecided.length,
      zeroUsageCalls: Array.filter(
        modelDecided,
        ({ completed, usage }) => completed && usage.costUsd === null && usage.inputTokens === null,
      ).length,
      invariantFailures: count(({ reason }) => reason?.startsWith("invariant_") ?? false),
    },
    fixturesPassed: count(({ evaluation }) => evaluation.fixturePassed),
    protectedFixtures: count(({ critical }) => critical),
    protectedFixturesPassed: count(
      ({ critical, evaluation }) => critical && evaluation.fixturePassed,
    ),
    passed: total(({ passed }) => passed),
    total: total(({ total: assertions }) => assertions),
    criticalPassed: total(({ criticalPassed }) => criticalPassed),
    criticalTotal: total(({ criticalTotal }) => criticalTotal),
    scorers: Array.map(scorerNames, scorerRate),
    producedLines: count(({ line }) => line !== null),
    latency: latencyOf(
      Array.filterMap(modelDecided, ({ latencyMs }) => Option.fromNullable(latencyMs)),
    ),
    usage: combineLinkEvalUsage(Array.map(results, ({ usage }) => usage)),
    judge: summarizeContextJudge(judged),
  };
};
