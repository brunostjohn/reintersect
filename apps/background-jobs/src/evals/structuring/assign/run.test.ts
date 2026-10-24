import type { AssignRunOptions } from "#evals/structuring/types";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient, FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Array, Effect, type Schema as EffectSchema, Layer, Option, Redacted } from "effect";
import { vi } from "vitest";
import { planAssignCalls } from "#evals/structuring/assign/commands";
import { makeCallMeter } from "#evals/structuring/assign/meter";
import { meteredSpec } from "#evals/structuring/assign/modelCalls";
import { loadAssignCorpus } from "#evals/structuring/assign/offline";
import {
  frontierPipeline,
  loadAssignRoutes,
  tierTwoPipeline,
} from "#evals/structuring/assign/pipelines";
import { runAssign } from "#evals/structuring/assign/run";

interface MockGenerateOptions<A, I, R> {
  readonly schema: EffectSchema.Schema<A, I, R>;
  readonly prompt: string | { readonly prefix: string; readonly suffix: string };
  readonly model: string;
}

const model = vi.hoisted(() => ({
  models: [] as string[],
  answer: (prompt: string) => {
    const targets = (/## Place these messages\n(.*)/.exec(prompt)?.[1] ?? "")
      .split(", ")
      .filter((alias) => alias !== "");
    const conversation = prompt.includes("\nC1") ? "C1" : "N1";

    return {
      assignments: targets.map((message) => ({
        message,
        conversation,
        confidence: 0.9,
        promise: "none" as const,
        promiseConfidence: 0.9,
      })),
      newConversations: conversation === "N1" ? [{ key: "N1", titleHint: "Launch week" }] : [],
    };
  },
}));

vi.mock("#ai", async () => {
  const { Effect: EffectRuntime, Schema } = await import("effect");

  return {
    REASONING_EFFORTS: ["none", "minimal", "low", "medium", "high", "xhigh"],
    generateObject: <A, I, R>({ schema, prompt, model: modelId }: MockGenerateOptions<A, I, R>) => {
      model.models.push(modelId);

      const text = typeof prompt === "string" ? prompt : `${prompt.prefix}${prompt.suffix}`;

      return Schema.decodeUnknown(schema)(model.answer(text)).pipe(
        EffectRuntime.map((value) => ({ value, usage: {}, costUsd: 0.01 })),
      );
    },
  };
});

const testLayer = Layer.mergeAll(
  BunContext.layer,
  AiObservabilityDisabled,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
);

const SCRIPTS = 2;

const options = (directory: string): AssignRunOptions => ({
  corpus: "fixtures",
  split: "test",
  pipeline: "both",
  offline: false,
  allowPaid: true,
  weights: Option.none(),
  out: Option.some(directory),
  scorerDirectory: `${directory}/no-scorer`,
  parity: false,
  scripts: [],
});

describe("structuring assign with a model", () => {
  it.scoped(
    "runs the frontier and tier 2 through the production assign route and scores both",
    () =>
      Effect.gen(function* () {
        const fileSystem = yield* FileSystem.FileSystem;

        const directory = yield* fileSystem.makeTempDirectoryScoped();
        const loaded = yield* loadAssignCorpus({
          corpus: "fixtures",
          split: "test",
          weights: Option.none(),
        });
        const corpus = { ...loaded, scripts: Array.take(loaded.scripts, SCRIPTS) };
        const routes = yield* loadAssignRoutes;
        const meter = yield* makeCallMeter;

        model.models.length = 0;

        const artifactPath = yield* runAssign({
          options: options(directory),
          corpus,
          specs: [
            meteredSpec(frontierPipeline(routes), meter),
            meteredSpec(tierTwoPipeline(routes, corpus.tiers), meter),
          ],
          meter: Option.some(meter),
        });
        const artifact = JSON.parse(yield* fileSystem.readFileString(artifactPath));
        const [frontier, cascade] = artifact.pipelines;
        const files = yield* fileSystem.readDirectory(directory);

        expect(artifact.identity).toMatchObject({ corpus: "fixtures", scripts: SCRIPTS });
        expect(frontier).toMatchObject({
          pipeline: "frontier",
          integrity: { violations: 0, usage: { failed: 0, unpriced: 0 } },
          metrics: { authority: "provisional" },
        });
        expect(frontier.integrity.usage.calls).toBeGreaterThan(0);
        expect(frontier.integrity.usage.byPass.batch).toBeUndefined();
        expect(cascade.pipeline).toBe("cascade");
        expect(Object.keys(cascade.integrity.usage.byPass)).toEqual(["batch"]);
        expect(frontier.integrity.usage.calls + cascade.integrity.usage.calls).toBe(
          model.models.length,
        );
        expect(frontier.integrity.usage.costUsd).toBeCloseTo(
          0.01 * frontier.integrity.usage.calls,
          6,
        );
        expect(frontier.provisional.pooled.messages).toBeGreaterThan(0);
        expect(frontier.provisional.pooled.unfiledRate).toBeLessThan(1);
        expect(files).toEqual(
          expect.arrayContaining([
            "gold.jsonl",
            "retrieval.frontier.jsonl",
            "predictions.frontier-final.jsonl",
            "predictions.cascade-final.jsonl",
          ]),
        );
        expect(Array.dedupe(model.models)).toEqual([
          routes.frontier.primary.model,
          routes.tierTwo.primary.model,
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect("plans the same production prompts without calling a model", () =>
    Effect.gen(function* () {
      const loaded = yield* loadAssignCorpus({
        corpus: "fixtures",
        split: "test",
        weights: Option.none(),
      });
      const corpus = { ...loaded, scripts: Array.take(loaded.scripts, SCRIPTS) };
      const routes = yield* loadAssignRoutes;

      model.models.length = 0;

      const calls = yield* planAssignCalls({ corpus, pipelines: [frontierPipeline(routes)] });

      expect(model.models).toEqual([]);
      expect(calls.length).toBeGreaterThan(0);
      expect(
        Array.every(
          calls,
          ({ label, prompt, model: modelId }) =>
            label.startsWith("frontier ") &&
            prompt.includes("## Place these messages") &&
            modelId === routes.frontier.primary.model,
        ),
      ).toBe(true);
    }).pipe(Effect.provide(testLayer)),
  );
});
