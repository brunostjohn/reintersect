import type { SettledJevRow } from "#evals/structuring/settled/rescore";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient, FileSystem, Path } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled, TypeSafe } from "@reintersect/effect/services";
import { Array, Effect, type Schema as EffectSchema, Layer, Option, Redacted } from "effect";
import { vi } from "vitest";
import { AGREED_JEV_THRESHOLDS, PROPOSAL_MIN } from "#circleChat/agreed/questions";
import { runSettledFrontier, settledFrontierCalls } from "#evals/structuring/frontier/settled";
import { summarizeSettledJev } from "#evals/structuring/settled/rescore";
import { rescoreSettledRun } from "#evals/structuring/settled/rescoreRun";

interface MockGenerateOptions<A, I, R> {
  readonly schema: EffectSchema.Schema<A, I, R>;
  readonly prompt: string;
}

const answerSettled = vi.hoisted(() => (prompt: string) => ({
  agreed: true,
  statement: "Go ahead with the proposal",
  evidenceMessageIds: [...prompt.split("\nMessages:\n")[1].matchAll(/^\[([^\]]+)\]/gm)].map(
    ([, id]) => id,
  ),
  confidence: 0.95,
}));

vi.mock("#ai", async () => {
  const { Effect: EffectRuntime, Schema } = await import("effect");

  return {
    REASONING_EFFORTS: ["none", "minimal", "low", "medium", "high", "xhigh"],
    generateObject: <A, I, R>({ schema, prompt }: MockGenerateOptions<A, I, R>) =>
      Schema.decodeUnknown(schema)(answerSettled(prompt)).pipe(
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

const jev = { requests: 0 };

const testLayer = Layer.mergeAll(
  BunContext.layer,
  FetchHttpClient.layer,
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
  Layer.succeed(
    TypeSafe,
    TypeSafe.make({
      isConfigured: true,
      systemOne: () =>
        Effect.sync(() => {
          jev.requests += 1;

          return {
            model: "jev-test",
            answers: {
              agreed: { type: "noul", noul: 0.95 },
              proposal: { type: "noul", noul: PROPOSAL_MIN / 2 },
              pushback: { type: "noul", noul: 0.05 },
            },
            usage: { input_tokens: 300, output_tokens: 3 },
          };
        }) as never,
    }),
  ),
);

describe("frontier settled run records the Jev second key", () => {
  it.scoped(
    "asks Jev once per example with a rules candidate, as the estimate planned, and rescoring the artifact recomputes the same gate and applies the thresholds",
    () =>
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;

        const directory = yield* fileSystem.makeTempDirectoryScoped();

        jev.requests = 0;

        yield* runSettledFrontier({
          task: "settled",
          pipeline: "frontier",
          allowPaid: true,
          out: Option.some(directory),
        });

        const runPath = path.join(directory, "run.json");
        const artifact = JSON.parse(yield* fileSystem.readFileString(runPath));
        const rows: ReadonlyArray<SettledJevRow> = artifact.rows;
        const planned = Array.filter(
          yield* settledFrontierCalls,
          ({ label }) => label === "jev agreed",
        );
        const combined = Option.getOrThrow(
          Array.findFirst(
            summarizeSettledJev(rows, AGREED_JEV_THRESHOLDS).systems,
            ({ name }) => name === "settled and Jev",
          ),
        );
        const gated = Array.filter(rows, ({ trace }) => trace.gated);

        const asked = Array.filter(rows, ({ trace }) => trace.trigger !== null);

        expect(jev.requests).toBe(planned.length);
        expect(Array.filter(rows, ({ jev: record }) => record !== null)).toHaveLength(
          planned.length,
        );
        expect(planned.length).toBe(asked.length);
        expect(Array.some(rows, ({ trace }) => trace.trigger === "candidate")).toBe(true);
        expect(Array.some(rows, ({ trace }) => trace.trigger === "signal")).toBe(true);
        expect(gated.length).toBeGreaterThan(0);
        expect(Array.every(gated, ({ jev: record }) => record?.outcome === "rejected")).toBe(true);
        expect(Array.some(rows, ({ example }) => example.source === "heldout")).toBe(true);
        expect(
          Array.every(combined.groups, ({ precision, recall }) => precision === 0 && recall === 0),
        ).toBe(true);
        expect(
          Array.every(
            summarizeSettledJev(rows, { agreedMin: 0, proposalMin: 0, pushbackMax: 1 }).systems,
            ({ name, groups }) =>
              name !== "settled and Jev" || Array.some(groups, ({ recall }) => recall > 0),
          ),
        ).toBe(true);

        const regated = yield* rescoreSettledRun({
          path: runPath,
          thresholds: {
            agreedMin: Option.none(),
            proposalMin: Option.some(0.1),
            pushbackMax: Option.none(),
          },
        });

        expect(regated.recomputed).toBe(rows.length);
        expect(regated.moved).toEqual([]);
        expect(regated.unanswered).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 120_000 },
  );
});
