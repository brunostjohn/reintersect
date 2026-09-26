import type { LinkContextJudgeVerdict } from "#evals/links/judge/schemas";
import type { ReferenceContextOutput } from "#referenceContext/contextualisePrompt";
import { fileURLToPath } from "node:url";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Exit, Layer, Ref } from "effect";
import { readContextFixtures, selectContextFixtures } from "#evals/links/context/corpus";
import { judgeGrading } from "#evals/links/context/run";
import { LinkContextJudge } from "#evals/links/judge/semantic";
import {
  ReferenceContextGeneration,
  ReferenceContextGenerationError,
} from "#referenceContext/generate";
import { recordContextBaseline } from "./baseline";
import { ContextGenerationUsage, LINK_EVAL_NO_USAGE } from "./budget";
import { makeLinkEvalCostCap } from "./costCap";
import { executeContextRuns } from "./multiRun";

const FIXTURES_DIRECTORY = fileURLToPath(new URL("../fixtures/context", import.meta.url));

const WRITTEN: ReferenceContextOutput = {
  decision: "write",
  reason: null,
  line: "Explains Nadia's checkout errors: in transaction mode each transaction can borrow a different connection, so a statement prepared on an earlier one is gone.",
  quote:
    "In transaction mode a server connection returns to the pool as soon as the transaction ends, so a statement prepared on one connection is not visible to the next transaction that borrows a different one.",
  memoryKey: null,
};

const SKIPPED: ReferenceContextOutput = {
  decision: "skip",
  reason: "nothing_to_add",
  line: null,
  quote: null,
  memoryKey: null,
};

const writesThenSkips = (calls: Ref.Ref<number>) =>
  Layer.succeed(
    ReferenceContextGeneration,
    ReferenceContextGeneration.make({
      generate: () =>
        Ref.getAndUpdate(calls, (count) => count + 1).pipe(
          Effect.map((count) => ({
            costUsd: 0.001,
            model: "openai/gpt-5.6-luna",
            output: count === 0 ? WRITTEN : SKIPPED,
          })),
        ),
    }),
  );

const APPROVED: LinkContextJudgeVerdict = {
  grounding: "grounded",
  relevance: "relevant",
  plainness: "plain",
  reason: "stub",
};

const writesThenFails = (calls: Ref.Ref<number>) =>
  Layer.succeed(
    ReferenceContextGeneration,
    ReferenceContextGeneration.make({
      generate: () =>
        Ref.getAndUpdate(calls, (count) => count + 1).pipe(
          Effect.flatMap((count) =>
            count === 0
              ? Effect.succeed({ costUsd: 0.001, model: "openai/gpt-5.6-luna", output: WRITTEN })
              : Effect.fail(new ReferenceContextGenerationError()),
          ),
        ),
    }),
  );

const approvingJudge = Layer.succeed(
  LinkContextJudge,
  LinkContextJudge.make({
    model: "anthropic/claude-sonnet-5",
    reasoningEffort: "none",
    judge: () =>
      Effect.succeed({
        verdict: APPROVED,
        usage: { ...LINK_EVAL_NO_USAGE, calls: 1, costUsd: 0.002 },
      }),
  }),
);

describe("executeContextRuns", () => {
  it.effect("reports mean, worst and spread across runs and per-fixture stability", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make(0);
      const fixtures = selectContextFixtures({
        fixtures: yield* readContextFixtures(FIXTURES_DIRECTORY),
        only: ["01", "10"],
      });
      const grading = yield* judgeGrading;
      const costCap = yield* makeLinkEvalCostCap(15);

      const aggregate = yield* executeContextRuns({
        concurrency: 1,
        costCap,
        fixtures,
        grading,
        runs: 2,
      }).pipe(Effect.provide(Layer.merge(writesThenSkips(calls), ContextGenerationUsage.Default)));

      expect(aggregate.runCount).toBe(2);
      expect(aggregate.summary.fixturePassRate).toStrictEqual({
        mean: 0.75,
        worst: 0.5,
        spread: 0.5,
      });
      expect(aggregate.summary.recall).toStrictEqual({ mean: 0.5, worst: 0, spread: 1 });
      expect(aggregate.summary.judgeUsage.calls).toBe(1);
      expect(aggregate.fixtures).toMatchObject([
        { fixture: "01-web-quote", runs: 2, passes: 1, alwaysPassed: false, producedLines: 1 },
        { fixture: "10-skip-thread-thin-under-80", runs: 2, passes: 2, alwaysPassed: true },
      ]);
      expect(aggregate.skipped).toEqual([]);
    }).pipe(Effect.provide(Layer.merge(BunContext.layer, approvingJudge))),
  );
});

describe("recordContextBaseline", () => {
  it.scoped("refuses a baseline with a failed generation or a short revision", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const calls = yield* Ref.make(0);

      const directory = yield* fileSystem.makeTempDirectoryScoped();
      const exit = yield* recordContextBaseline({
        codeRevision: "0123456789abcdef0123456789abcdef01234567",
        concurrency: 1,
        directory: FIXTURES_DIRECTORY,
        out: `${directory}/baseline-runs.json`,
      }).pipe(
        Effect.provide(Layer.merge(writesThenFails(calls), ContextGenerationUsage.Default)),
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["DECISION_EVAL_ONLY", "01"]]))),
        Effect.exit,
      );
      const refused = yield* recordContextBaseline({
        codeRevision: "abc123",
        concurrency: 1,
        directory: FIXTURES_DIRECTORY,
        out: `${directory}/never.json`,
      }).pipe(
        Effect.provide(Layer.merge(writesThenFails(calls), ContextGenerationUsage.Default)),
        Effect.exit,
      );

      expect(Exit.isFailure(exit)).toBe(true);
      expect(yield* fileSystem.exists(`${directory}/baseline-runs.json`)).toBe(true);
      expect(Exit.isFailure(refused)).toBe(true);
      expect(yield* fileSystem.exists(`${directory}/never.json`)).toBe(false);
    }).pipe(Effect.provide(Layer.merge(BunContext.layer, approvingJudge))),
  );
});
