import { fileURLToPath } from "node:url";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Exit, Layer, Option } from "effect";
import { runContextCorpus } from "#evals/links/context/run";
import { ReferenceContextGeneration } from "#referenceContext/generate";
import { ContextGenerationUsage } from "./budget";
import { linkEvalCostStop, makeLinkEvalCostCap } from "./costCap";

const FIXTURES_DIRECTORY = fileURLToPath(new URL("../fixtures/context", import.meta.url));

const pricedGeneration = (costUsd: number) =>
  Layer.succeed(
    ReferenceContextGeneration,
    ReferenceContextGeneration.make({
      generate: () =>
        Effect.succeed({
          costUsd,
          model: "openai/gpt-5.6-luna",
          output: {
            decision: "skip",
            reason: "nothing_to_add",
            line: null,
            quote: null,
            memoryKey: null,
          },
        }),
    }),
  );

describe("linkEvalCostStop", () => {
  it("never stops before the first fixture has been priced", () => {
    expect(
      Option.isNone(linkEvalCostStop({ capUsd: 0.01, totals: { fixtures: 0, costUsd: 0 } })),
    ).toBe(true);
  });

  it("keeps running while the next fixture at the mean cost stays inside the cap", () => {
    expect(
      Option.isNone(linkEvalCostStop({ capUsd: 3, totals: { fixtures: 2, costUsd: 2 } })),
    ).toBe(true);
  });

  it("stops when the mean fixture cost would carry the run past the cap", () => {
    const stop = linkEvalCostStop({ capUsd: 2.5, totals: { fixtures: 2, costUsd: 2 } });

    expect(Option.getOrThrow(stop)).toContain("2.50 USD cap");
  });
});

describe("makeLinkEvalCostCap", () => {
  it.effect("counts an unpriced fixture at zero and remembers why it stopped", () =>
    Effect.gen(function* () {
      const cap = yield* makeLinkEvalCostCap(1);

      yield* cap.record(0.6);
      yield* cap.record(null);

      expect(yield* cap.totals).toStrictEqual({ fixtures: 2, costUsd: 0.6 });
      expect(Option.isNone(yield* cap.stop)).toBe(true);

      yield* cap.record(0.3);

      expect(Option.isSome(yield* cap.stop)).toBe(true);
      expect(Option.isSome(yield* cap.stopped)).toBe(true);
    }),
  );
});

describe("the cost cap in a corpus run", () => {
  it.scoped("stops before the next fixture, writes STOPPED.json and fails the run", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const directory = yield* fileSystem.makeTempDirectoryScoped();
      const out = `${directory}/context.json`;
      const exit = yield* runContextCorpus({
        codeRevision: null,
        concurrency: 1,
        directory: FIXTURES_DIRECTORY,
        only: ["01", "02", "03"],
        out,
      }).pipe(
        Effect.provide(Layer.merge(pricedGeneration(0.002), ContextGenerationUsage.Default)),
        Effect.withConfigProvider(
          ConfigProvider.fromMap(new Map([["LINK_EVAL_COST_CAP_USD", "0.003"]])),
        ),
        Effect.exit,
      );
      const stop = JSON.parse(yield* fileSystem.readFileString(`${directory}/STOPPED.json`));
      const saved = JSON.parse(yield* fileSystem.readFileString(out));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(stop).toMatchObject({
        kind: "cost_cap",
        capUsd: 0.003,
        spentUsd: 0.002,
        fixturesCompleted: 1,
        skippedFixtures: ["02-granola-quote", "03-memory-cited-decision"],
      });
      expect(saved.integrity.skipped).toEqual(["02-granola-quote", "03-memory-cited-decision"]);
      expect(saved.fixtures).toHaveLength(1);
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
