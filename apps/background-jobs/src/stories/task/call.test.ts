import type { LanguageModelV4CallOptions, LanguageModelV4Usage } from "@ai-sdk/provider";
import type { ModelDetails } from "@reintersect/effect/schema";
import type { SubscriptionModelRoute } from "#ai/subscription/types";
import type { MemorySubscriptionServices } from "#memory/types";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import {
  AiObservabilityDisabled,
  CredentialOwner,
  RedisClientService,
} from "@reintersect/effect/services";
import { UserModelCredentialsTestLayer } from "@reintersect/effect/test";
import { MockLanguageModelV4 } from "ai/test";
import { Cause, Effect, Exit, Layer, Option, Schema } from "effect";
import { vi } from "vitest";

const stub = vi.hoisted(() => ({ model: undefined as unknown }));

vi.mock("@reintersect/effect/ai", async (importOriginal) => {
  const original = await importOriginal<typeof import("@reintersect/effect/ai")>();
  const { Cause: EffectCause, Effect: EffectRuntime } = await import("effect");
  const adapter = () =>
    stub.model === undefined
      ? EffectRuntime.fail(new EffectCause.NoSuchElementException())
      : EffectRuntime.sync(() => () => stub.model);

  return { ...original, createCodex: adapter, createClaudeCode: adapter };
});

const { callStoryModel } = await import("#stories/task/call");
const { openRouterStoryRoute, STORY_FRONTIER_MODEL } = await import("#stories/model/routes");
const { openRouterAnswer, scriptedOpenRouter } = await import("#stories/task/testFixtures");

const USAGE: LanguageModelV4Usage = {
  inputTokens: { total: 128, noCache: 128, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 64, text: 40, reasoning: 24 },
};

const CODEX_MODEL: ModelDetails = {
  provider: "OpenAICodex",
  id: "gpt-6.1-sol",
  displayName: "GPT-6.1-Sol",
  maxOutputTokens: 32_000,
  reasoningEfforts: ["low", "medium", "high"],
};

const CLAUDE_MODEL: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-opus-5-5",
  displayName: "Claude Opus 5.5",
  maxOutputTokens: 64_000,
  reasoningEfforts: ["low", "medium", "high"],
};

const VerdictSchema = Schema.Struct({
  verdict: Schema.Literal("keep", "drop"),
  reason: Schema.String,
});

const VERDICT = { verdict: "keep", reason: "It belongs with the launch story." } as const;

const INSTRUCTIONS = "Decide whether the unit belongs to the story.";

const TestServices = Layer.mergeAll(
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

const subscriptionRoute = (model: ModelDetails, provider: ModelProvider) =>
  Effect.map(
    Effect.context<MemorySubscriptionServices>(),
    (services) =>
      ({
        kind: "subscription",
        model,
        modelProvider: provider,
        reasoningEffort: "medium",
        services,
        owner: CredentialOwner.User({ userId: "local-eval" }),
        accountId: Option.none(),
      }) satisfies SubscriptionModelRoute,
  ).pipe(Effect.provide(TestServices));

const ask = (route: Effect.Effect.Success<ReturnType<typeof subscriptionRoute>>) =>
  callStoryModel({
    route,
    schema: VerdictSchema,
    instructions: INSTRUCTIONS,
    messages: [{ role: "user", content: "Unit u1 talks about the launch checklist." }],
  });

describe("callStoryModel on a subscription route", () => {
  it.effect(
    "sends the call to the Codex adapter, costs nothing and leaves OpenRouter alone",
    () => {
      const model = respondWith(JSON.stringify(VERDICT));
      const openRouter = scriptedOpenRouter(() => openRouterAnswer(VERDICT, 0.25));
      stub.model = model;

      return Effect.gen(function* () {
        const route = yield* subscriptionRoute(CODEX_MODEL, ModelProvider.OpenAICodex);

        const reply = yield* ask(route);

        expect(reply).toMatchObject({ _tag: "Answer", value: VERDICT });
        expect(reply.costUsd).toStrictEqual(Option.some(0));
        expect(openRouter.requests).toHaveLength(0);

        const call = model.doGenerateCalls[0] as LanguageModelV4CallOptions;

        expect(model.doGenerateCalls).toHaveLength(1);
        expect(call.responseFormat?.type).toBe("json");
        expect(call.providerOptions?.openai).toStrictEqual({ strictJsonSchema: false });
        expect(call.prompt[0]?.role).toBe("user");
      }).pipe(Effect.provide(Layer.merge(openRouter.layer, AiObservabilityDisabled)));
    },
  );

  it.effect("keeps the instructions as the system prompt on Claude Code", () => {
    const model = respondWith(JSON.stringify(VERDICT));
    const openRouter = scriptedOpenRouter(() => openRouterAnswer(VERDICT, 0.25));
    stub.model = model;

    return Effect.gen(function* () {
      const route = yield* subscriptionRoute(CLAUDE_MODEL, ModelProvider.AnthropicClaudeCode);

      const reply = yield* ask(route);

      expect(reply._tag).toBe("Answer");

      const call = model.doGenerateCalls[0] as LanguageModelV4CallOptions;

      expect(call.prompt[0]).toMatchObject({ role: "system", content: INSTRUCTIONS });
      expect(call.providerOptions?.anthropic).toMatchObject({
        structuredOutputMode: "outputFormat",
      });
      expect(openRouter.requests).toHaveLength(0);
    }).pipe(Effect.provide(Layer.merge(openRouter.layer, AiObservabilityDisabled)));
  });

  it.effect("fails as unavailable when the subscription adapter can't start", () => {
    const openRouter = scriptedOpenRouter(() => openRouterAnswer(VERDICT, 0.25));
    stub.model = undefined;

    return Effect.gen(function* () {
      const route = yield* subscriptionRoute(CODEX_MODEL, ModelProvider.OpenAICodex);

      const exit = yield* Effect.exit(ask(route));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(
        Exit.isFailure(exit) &&
          Option.exists(
            Cause.failureOption(exit.cause),
            (error) => error.failure === "unavailable",
          ),
      ).toBe(true);
      expect(openRouter.requests).toHaveLength(0);
    }).pipe(Effect.provide(Layer.merge(openRouter.layer, AiObservabilityDisabled)));
  });
});

describe("callStoryModel on an OpenRouter route", () => {
  it.effect("still calls OpenRouter and reads its cost", () => {
    const model = respondWith(JSON.stringify(VERDICT));
    const openRouter = scriptedOpenRouter(() => openRouterAnswer(VERDICT, 0.25));
    stub.model = model;

    return Effect.gen(function* () {
      const reply = yield* callStoryModel({
        route: openRouterStoryRoute(STORY_FRONTIER_MODEL, "low"),
        schema: VerdictSchema,
        instructions: INSTRUCTIONS,
        messages: [{ role: "user", content: "Unit u1 talks about the launch checklist." }],
      });

      expect(reply).toMatchObject({ _tag: "Answer", value: VERDICT });
      expect(reply.costUsd).toStrictEqual(Option.some(0.25));
      expect(openRouter.requests).toHaveLength(1);
      expect(openRouter.requests[0]?.model).toBe(STORY_FRONTIER_MODEL);
      expect(model.doGenerateCalls).toHaveLength(0);
    }).pipe(Effect.provide(Layer.merge(openRouter.layer, AiObservabilityDisabled)));
  });
});
