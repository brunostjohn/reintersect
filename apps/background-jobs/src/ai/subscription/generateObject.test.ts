import type { LanguageModelV4CallOptions, LanguageModelV4Usage } from "@ai-sdk/provider";
import type { MemoryExtractionWire } from "@reintersect/agent-memory/extraction";
import type { ModelDetails } from "@reintersect/effect/schema";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { MemoryExtractionWireSchema } from "@reintersect/agent-memory/extraction";
import { ModelProvider } from "@reintersect/database";
import { AiObservabilityDisabled, RedisClientService } from "@reintersect/effect/services";
import { UserModelCredentialsTestLayer } from "@reintersect/effect/test";
import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { Duration, Effect, Layer } from "effect";
import { vi } from "vitest";

const stub = vi.hoisted(() => ({ model: undefined as unknown }));

vi.mock("@reintersect/effect/ai", async (importOriginal) => {
  const original = await importOriginal<typeof import("@reintersect/effect/ai")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...original,
    createCodex: () => EffectRuntime.sync(() => () => stub.model),
  };
});

const { generateSubscriptionObject } = await import("./generateObject");

const USAGE: LanguageModelV4Usage = {
  inputTokens: { total: 128, noCache: 128, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 64, text: 40, reasoning: 24 },
};

const MODEL: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-5.6-luna",
  displayName: "GPT-5.6-Luna",
  maxOutputTokens: 32_000,
  reasoningEfforts: ["low", "medium", "high", "xhigh", "max"],
};

const MEMORY = {
  text: "Bruno keeps pull requests under 750 lines of source and splits them otherwise.",
  kind: "preference",
  scope: { kind: "member", memberHandle: "m1" },
  aboutMember: "m1",
  validUntil: null,
  dueOn: null,
  tag: null,
  operation: "add",
  supersedes: null,
  sources: [{ messageHandle: "s1", quote: null }],
  salience: "detail",
  entities: [],
  relations: [],
};

const TestLayer = Layer.mergeAll(
  AiObservabilityDisabled,
  Layer.succeed(RedisClientService, {} as never),
  KeyValueStore.layerMemory,
  UserModelCredentialsTestLayer,
);

const respondWith = (text: string) =>
  new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text" as const, text }],
      finishReason: { unified: "stop" as const, raw: "stop" },
      usage: USAGE,
      warnings: [],
    }),
  });

const failWithOverload = () =>
  new MockLanguageModelV4({
    doGenerate: () =>
      Promise.reject(
        new APICallError({
          message: "The provider is overloaded.",
          url: "https://example.invalid/v1/responses",
          requestBodyValues: {},
          statusCode: 503,
        }),
      ),
  });

const extract = generateSubscriptionObject({
  instructions: "Extract the memories from this conversation.",
  model: MODEL,
  modelProvider: ModelProvider.OpenAICodex,
  prompt: "Bruno said he keeps pull requests small.",
  promptRef: { name: "memory-extraction", version: 1 },
  properties: { purpose: "memory" },
  reasoningEffort: "low",
  schema: MemoryExtractionWireSchema,
  spanName: "memory_extraction",
  timeout: Duration.minutes(2),
  userId: "usr_1",
});

describe("generateSubscriptionObject", () => {
  it.effect("decodes the wire the subscription model returned", () => {
    const model = respondWith(JSON.stringify({ memories: [MEMORY], clarifications: [] }));
    stub.model = model;

    return Effect.gen(function* () {
      const { value, usage, durationMs } = yield* extract;

      const wire: MemoryExtractionWire = value;

      expect(wire.memories).toHaveLength(1);
      expect(wire.memories[0]?.text).toBe(MEMORY.text);
      expect(usage.inputTokens).toBe(128);
      expect(durationMs).toBeGreaterThanOrEqual(0);

      const call = model.doGenerateCalls[0] as LanguageModelV4CallOptions;

      expect(call.maxOutputTokens).toBe(MODEL.maxOutputTokens);
      expect(call.providerOptions?.openai).toStrictEqual({ strictJsonSchema: false });
      expect(call.responseFormat?.type).toBe("json");
    }).pipe(Effect.provide(TestLayer));
  });

  it.effect("fails when the model returns a wire the schema rejects", () => {
    stub.model = respondWith(
      JSON.stringify({ memories: [{ ...MEMORY, sources: [] }], clarifications: [] }),
    );

    return Effect.gen(function* () {
      const error = yield* Effect.flip(extract);

      expect(error._tag).toBe("AiGenerationError");
    }).pipe(Effect.provide(TestLayer));
  });

  it.effect("spends one provider call on a retryable failure", () => {
    const model = failWithOverload();
    stub.model = model;

    return Effect.gen(function* () {
      const error = yield* Effect.flip(extract);

      expect(error._tag).toBe("AiGenerationError");
      expect(model.doGenerateCalls).toHaveLength(1);
    }).pipe(Effect.provide(TestLayer));
  });
});
