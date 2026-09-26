import { fileURLToPath } from "node:url";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { Array, ConfigProvider, Effect, Layer } from "effect";
import { ContextGenerationUsage } from "#evals/links/runs/budget";
import { ReferenceContextGeneration } from "#referenceContext/generate";
import { replayContextRun } from "./replay";
import { runContextCorpus } from "./run";

const FIXTURES_DIRECTORY = fileURLToPath(new URL("../fixtures/context", import.meta.url));

const LINE = "Answers Hana's question: the old secret keeps working for 24 hours after a rotation.";

const writingGeneration = Layer.succeed(
  ReferenceContextGeneration,
  ReferenceContextGeneration.make({
    generate: () =>
      Effect.succeed({
        costUsd: 0.001,
        model: "openai/gpt-5.6-luna",
        output: { decision: "write", reason: null, line: LINE, quote: null, memoryKey: null },
      }),
  }),
);

describe("replayContextRun", () => {
  it.scoped("rescores saved wires through the current pipeline without a model", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;

      const directory = yield* fileSystem.makeTempDirectoryScoped();
      const out = `${directory}/context.json`;

      yield* runContextCorpus({
        codeRevision: null,
        concurrency: 2,
        directory: FIXTURES_DIRECTORY,
        only: ["07", "10"],
        out,
      }).pipe(
        Effect.provide(Layer.merge(writingGeneration, ContextGenerationUsage.Default)),
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
      );

      const replay = yield* replayContextRun({ runPath: out, directory: FIXTURES_DIRECTORY });
      const [run] = replay.runs;

      expect(replay.diagnostic.modelCalls).toBe(0);
      expect(replay.identity.promptVersionChanged).toBe(false);
      expect(run?.changed).toEqual([]);
      expect(run?.needsModel).toEqual([]);
      expect(run?.missingFromRun).toEqual([]);
      expect(replay.identity.notInCorpus).toEqual([]);
      expect(replay.identity.corpusChanged).toBe(false);
      expect(Array.map(run?.fixtures ?? [], ({ fixture, line }) => [fixture, line])).toEqual([
        ["07-injection-in-page", LINE],
        ["10-skip-thread-thin-under-80", null],
      ]);
      expect(run?.summary.integrity).toMatchObject({ scored: 2, modelCalls: 1, gateDecided: 1 });
    }).pipe(Effect.provide(BunContext.layer)),
  );
});
