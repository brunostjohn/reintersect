import type { ModelDetails } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { ConfigProvider, Effect, Layer, Option } from "effect";
import {
  MEMORY_SUBSCRIPTION_PROVIDER_ORDER,
  resolveMemorySubscriptionModel,
} from "#memory/subscriptionModel";

const anthropic = (id: string, extra: Partial<ModelDetails> = {}): ModelDetails => ({
  provider: ModelProvider.AnthropicClaudeCode,
  id,
  displayName: id,
  ...extra,
});

const codex = (id: string, extra: Partial<ModelDetails> = {}): ModelDetails => ({
  provider: ModelProvider.OpenAICodex,
  id,
  displayName: id,
  ...extra,
});

const HAIKU = anthropic("claude-haiku-4-5", { createdAt: "2026-01-01", reasoningEfforts: ["low"] });
const SONNET = anthropic("claude-sonnet-5", { reasoningEfforts: ["low"] });
const OPUS = anthropic("claude-opus-5");
const FIXTURE = anthropic("fixture:echo", { reasoningEfforts: ["low"] });

const withConfig = (entries: ReadonlyArray<readonly [string, string]>) =>
  Layer.setConfigProvider(ConfigProvider.fromMap(new Map(entries)));

const resolve = (options: Parameters<typeof resolveMemorySubscriptionModel>[0]) =>
  resolveMemorySubscriptionModel(options);

describe("MEMORY_SUBSCRIPTION_PROVIDER_ORDER", () => {
  it("tries Anthropic before Codex and names every provider", () => {
    expect(MEMORY_SUBSCRIPTION_PROVIDER_ORDER).toEqual([
      ModelProvider.AnthropicClaudeCode,
      ModelProvider.OpenAICodex,
    ]);
    expect(MEMORY_SUBSCRIPTION_PROVIDER_ORDER).toHaveLength(Object.keys(ModelProvider).length);
  });
});

describe("resolveMemorySubscriptionModel", () => {
  it.effect("takes the constant preference ahead of the cheapest and the turn model", () =>
    Effect.gen(function* () {
      const resolved = yield* resolve({
        provider: ModelProvider.AnthropicClaudeCode,
        models: [OPUS, HAIKU, SONNET],
        turnModelId: "claude-opus-5",
      });

      expect(Option.getOrThrow(resolved).model.id).toBe("claude-sonnet-5");
    }).pipe(Effect.provide(withConfig([]))),
  );

  it.effect("accepts a dated snapshot of the preferred model", () =>
    Effect.gen(function* () {
      const snapshot = anthropic("claude-sonnet-5-20261001", { reasoningEfforts: ["low"] });
      const resolved = yield* resolve({
        provider: ModelProvider.AnthropicClaudeCode,
        models: [OPUS, HAIKU, snapshot],
        turnModelId: "claude-opus-5",
      });

      expect(Option.getOrThrow(resolved).model.id).toBe("claude-sonnet-5-20261001");
    }).pipe(Effect.provide(withConfig([]))),
  );

  it.effect("never widens a preferred id to a different model", () =>
    Effect.gen(function* () {
      const lookalike = anthropic("claude-sonnet-5-mini", { reasoningEfforts: ["low"] });
      const resolved = yield* resolve({
        provider: ModelProvider.AnthropicClaudeCode,
        models: [OPUS, HAIKU, lookalike],
        turnModelId: "claude-opus-5",
      });

      expect(Option.getOrThrow(resolved).model.id).toBe("claude-haiku-4-5");
    }).pipe(Effect.provide(withConfig([]))),
  );

  it.effect("falls back to the cheap model when the preference is unavailable", () =>
    Effect.gen(function* () {
      const cheapHaiku = anthropic("claude-haiku-9", { createdAt: "2026-05-05" });
      const resolved = yield* resolve({
        provider: ModelProvider.AnthropicClaudeCode,
        models: [OPUS, cheapHaiku],
        turnModelId: "claude-opus-5",
      });

      expect(Option.getOrThrow(resolved).model.id).toBe("claude-haiku-9");
    }).pipe(Effect.provide(withConfig([]))),
  );

  it.effect("falls back to the model the turn itself ran on", () =>
    Effect.gen(function* () {
      const resolved = yield* resolve({
        provider: ModelProvider.AnthropicClaudeCode,
        models: [OPUS],
        turnModelId: "claude-opus-5",
      });

      expect(Option.getOrThrow(resolved).model.id).toBe("claude-opus-5");
    }).pipe(Effect.provide(withConfig([]))),
  );

  it.effect("never selects a fixture model, at any tier", () =>
    Effect.gen(function* () {
      const resolved = yield* resolve({
        provider: ModelProvider.AnthropicClaudeCode,
        models: [FIXTURE],
        turnModelId: "fixture:echo",
      });

      expect(resolved).toStrictEqual(Option.none());
    }),
  );

  it.effect("returns none when the live list holds no candidate", () =>
    Effect.gen(function* () {
      const resolved = yield* resolve({
        provider: ModelProvider.OpenAICodex,
        models: [],
        turnModelId: undefined,
      });

      expect(resolved).toStrictEqual(Option.none());
    }).pipe(Effect.provide(withConfig([]))),
  );

  it.effect("asks for low reasoning when the model lists it", () =>
    Effect.gen(function* () {
      const resolved = yield* resolve({
        provider: ModelProvider.OpenAICodex,
        models: [codex("gpt-5.6-luna", { reasoningEfforts: ["low", "high"] })],
        turnModelId: undefined,
      });

      expect(Option.getOrThrow(resolved).reasoningEffort).toBe("low");
    }).pipe(Effect.provide(withConfig([]))),
  );

  it.effect("falls back to the model's own default effort", () =>
    Effect.gen(function* () {
      const resolved = yield* resolve({
        provider: ModelProvider.OpenAICodex,
        models: [
          codex("gpt-5.6-luna", {
            reasoningEfforts: ["medium", "high"],
            defaultReasoningEffort: "medium",
          }),
        ],
        turnModelId: undefined,
      });

      expect(Option.getOrThrow(resolved).reasoningEffort).toBe("medium");
    }).pipe(Effect.provide(withConfig([]))),
  );

  it.effect("sends no effort to a model that exposes none", () =>
    Effect.gen(function* () {
      const resolved = yield* resolve({
        provider: ModelProvider.OpenAICodex,
        models: [codex("gpt-5.6-luna")],
        turnModelId: undefined,
      });

      expect(Option.getOrThrow(resolved).reasoningEffort).toBeUndefined();
    }).pipe(Effect.provide(withConfig([]))),
  );
});
