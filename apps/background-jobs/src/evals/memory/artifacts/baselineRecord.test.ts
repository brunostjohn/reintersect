import { OpenRouterClient } from "@effect/ai-openrouter";
import { FetchHttpClient, FileSystem, Path } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Effect, Layer, Redacted } from "effect";
import { vi } from "vitest";
import { recordMemoryBaseline } from "#evals/memory/artifacts/baselineRecord";

const BaselineStubs = Layer.mergeAll(
  AiObservabilityDisabled,
  FileSystem.layerNoop({}),
  Path.layer,
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(
    Layer.provide(FetchHttpClient.layer),
  ),
);

const aggregateStub = vi.hoisted(() => ({
  concurrency: 1 as number | null,
  extractionModel: "claude-opus-5",
  fallbacks: 0,
  judgeModel: "anthropic/claude-sonnet-5",
  usageLimitFailures: 0,
}));

vi.mock("#evals/memory/extraction/fixtureBundles", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#evals/memory/extraction/fixtureBundles")>();
  const { Effect: EffectRuntime } = await import("effect");

  return { ...actual, readMemoryEvalFixtures: () => EffectRuntime.succeed([]) };
});

vi.mock("#evals/memory/runs/multiRun", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#evals/memory/runs/multiRun")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...actual,
    evaluateMemoryFixtureRuns: ({ runs }: { readonly runs: number }) =>
      EffectRuntime.succeed({
        runCount: runs,
        graded: true,
        concurrency: aggregateStub.concurrency,
        selectedFixtureNames: [],
        extractionPromptVersion: "1",
        extractionModel: aggregateStub.extractionModel,
        extractionReasoningEffort: "low",
        extractionRoute: "subscription",
        extractionProvider: "AnthropicClaudeCode",
        judgeModel: aggregateStub.judgeModel,
        judgePromptVersion: "1",
        judgeReasoningEffort: "low",
        summary: {
          fixtures: 0,
          failed: 0,
          judgeFailures: 0,
          fallbacks: aggregateStub.fallbacks,
          usageLimitFailures: aggregateStub.usageLimitFailures,
        },
        perRun: [],
        fixtures: [],
      }),
  };
});

const CODE_REVISION = "a".repeat(40);

const recordFailure = (codeRevision: string) =>
  recordMemoryBaseline({ directory: "fixtures", codeRevision }).pipe(
    Effect.flip,
    Effect.map((error) => error.message),
    Effect.provide(BaselineStubs),
  );

describe("recordMemoryBaseline", () => {
  it.effect("refuses a revision that is not a full commit SHA", () =>
    Effect.gen(function* () {
      expect(yield* recordFailure("abc123")).toContain("full 40-character Git SHA");
    }),
  );

  it.effect("refuses a run whose calls fell back off the requested route", () =>
    Effect.gen(function* () {
      aggregateStub.fallbacks = 1;
      aggregateStub.usageLimitFailures = 0;

      expect(yield* recordFailure(CODE_REVISION)).toContain("route fallbacks must be zero");
    }),
  );

  it.effect("refuses a run that hit a provider usage limit", () =>
    Effect.gen(function* () {
      aggregateStub.fallbacks = 0;
      aggregateStub.usageLimitFailures = 1;

      expect(yield* recordFailure(CODE_REVISION)).toContain("usage limit failures must be zero");
    }),
  );

  it.effect("records the route, the provider and the concurrency the run resolved", () =>
    Effect.gen(function* () {
      aggregateStub.fallbacks = 0;
      aggregateStub.usageLimitFailures = 0;
      aggregateStub.concurrency = 3;

      const record = yield* recordMemoryBaseline({
        directory: "fixtures",
        codeRevision: CODE_REVISION,
      }).pipe(Effect.provide(BaselineStubs));

      expect(record.identity.concurrency).toBe(3);
      expect(record.identity.extraction.route).toBe("subscription");
      expect(record.identity.extraction.provider).toBe("AnthropicClaudeCode");
    }),
  );

  it.effect("refuses a run whose judge is the extraction model", () =>
    Effect.gen(function* () {
      aggregateStub.fallbacks = 0;
      aggregateStub.usageLimitFailures = 0;
      aggregateStub.judgeModel = aggregateStub.extractionModel;

      expect(yield* recordFailure(CODE_REVISION)).toContain(
        "the judge model must not be the extraction model",
      );
    }),
  );
});
