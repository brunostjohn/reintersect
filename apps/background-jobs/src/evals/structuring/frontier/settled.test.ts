import type { SettledGateRow } from "#evals/structuring/settled/rescore";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient, FileSystem, Path } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Array, Effect, type Schema as EffectSchema, Layer, Option, Redacted } from "effect";
import { vi } from "vitest";
import { runSettledFrontier, settledFrontierCalls } from "#evals/structuring/frontier/settled";
import { summarizeSettledGate } from "#evals/structuring/settled/rescore";
import { rescoreSettledRun } from "#evals/structuring/settled/rescoreRun";

interface MockGenerateOptions<A, I, R> {
  readonly schema: EffectSchema.Schema<A, I, R>;
  readonly prompt: string;
}

interface FrontierSettledRow extends SettledGateRow {
  readonly trace: SettledGateRow["trace"] & { readonly valid: boolean };
}

const model = vi.hoisted(() => {
  const state = { calls: 0 };

  return {
    state,
    answer: (prompt: string) => {
      state.calls += 1;

      const [proposalId, ...acceptanceIds] = [
        ...prompt.split("\nMessages:\n")[1].matchAll(/^\[([^\]]+)\]/gm),
      ].map(([, id]) => id);

      return {
        proposals: [
          {
            proposalId,
            kind: "plan",
            commits: true,
            acceptanceIds,
            objectionIds: [],
            statement: "Go ahead with the proposal",
          },
        ],
      };
    },
  };
});

vi.mock("#ai", async () => {
  const { Effect: EffectRuntime, Schema } = await import("effect");

  return {
    REASONING_EFFORTS: ["none", "minimal", "low", "medium", "high", "xhigh"],
    generateObject: <A, I, R>({ schema, prompt }: MockGenerateOptions<A, I, R>) =>
      Schema.decodeUnknown(schema)(model.answer(prompt)).pipe(
        EffectRuntime.map((value) => ({ value, usage: {}, costUsd: 0.01 })),
      ),
  };
});

vi.mock("#evals/documents/catalog", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#evals/documents/catalog")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...actual,
    loadOpenRouterCatalog: () => EffectRuntime.succeed({ data: [], undecodedModels: 0 }),
  };
});

const testLayer = Layer.mergeAll(
  BunContext.layer,
  FetchHttpClient.layer,
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
);

describe("frontier settled run records the production gate", () => {
  it.scoped(
    "asks the settled model once per example, as the estimate planned, and rescoring the artifact recomputes the same gate",
    () =>
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;

        const directory = yield* fileSystem.makeTempDirectoryScoped();

        model.state.calls = 0;

        yield* runSettledFrontier({
          task: "settled",
          pipeline: "frontier",
          allowPaid: true,
          out: Option.some(directory),
        });

        const runPath = path.join(directory, "run.json");
        const artifact = JSON.parse(yield* fileSystem.readFileString(runPath));
        const rows: ReadonlyArray<FrontierSettledRow> = artifact.rows;
        const planned = yield* settledFrontierCalls;
        const asProduction = Option.getOrThrow(
          Array.findFirst(
            summarizeSettledGate(rows).systems,
            ({ name }) => name === "settled, as production asks",
          ),
        );
        const gated = Array.filter(rows, ({ trace }) => trace.gated);

        expect(model.state.calls).toBe(planned.length);
        expect(planned.length).toBe(rows.length);
        expect(Array.some(rows, ({ trace }) => trace.trigger === "candidate")).toBe(true);
        expect(Array.some(rows, ({ trace }) => trace.trigger === "signal")).toBe(true);
        expect(gated.length).toBeGreaterThan(0);
        expect(Array.every(gated, ({ trace }) => trace.valid)).toBe(true);
        expect(Array.some(rows, ({ example }) => example.source === "heldout")).toBe(true);
        expect(Array.some(asProduction.groups, ({ recall }) => recall > 0)).toBe(true);

        const regated = yield* rescoreSettledRun({ path: runPath });

        expect(regated.recomputed).toBe(rows.length);
        expect(regated.moved).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 120_000 },
  );
});
