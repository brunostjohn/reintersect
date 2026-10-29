import { describe, expect, it } from "@effect/vitest";
import { isStepCount } from "ai";
import { ConfigError, ConfigProvider, Effect, Option, Runtime, Schema } from "effect";
import { generateText } from "#ai/vercelSdk/generateText";
import { tool } from "#ai/vercelSdk/tool";
import { OpenRouterModels, OpenRouterModelsTest, openRouterCostUsd } from "./openRouter";

interface RecordedRequest {
  readonly url: string;
  readonly authorization: string | null;
  readonly body: unknown;
}

const USAGE = { prompt_tokens: 42, completion_tokens: 7, total_tokens: 49, cost: 0.000_31 };

const completion = (message: object, finishReason: "stop" | "tool_calls") => ({
  id: "gen-1",
  model: "openai/gpt-6.1-sol",
  provider: "OpenAI",
  choices: [{ index: 0, message: { role: "assistant", ...message }, finish_reason: finishReason }],
  usage: USAGE,
});

const stubOpenRouter = (completions: ReadonlyArray<object>) => {
  const requests: Array<RecordedRequest> = [];

  const fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const request = new Request(input, init);

      requests.push({
        url: request.url,
        authorization: request.headers.get("authorization"),
        body: await request.json(),
      });

      return Response.json(completions[requests.length - 1]);
    },
    { preconnect: () => undefined },
  );

  return { requests, fetch };
};

const lookupCircle = tool({
  description: "Look up a circle by id.",
  inputSchema: Schema.Struct({
    circleId: Schema.String.annotations({ description: "The circle id." }),
  }),
  runtime: Runtime.defaultRuntime,
  execute: ({ circleId }) => Effect.succeed({ circleId, title: "Launch" }),
});

describe("OpenRouterModels", () => {
  it.effect("sends the model id, reasoning effort, usage accounting and provider order", () => {
    const stub = stubOpenRouter([completion({ content: "Hello." }, "stop")]);

    return Effect.gen(function* () {
      const models = yield* OpenRouterModels;

      const result = yield* generateText({
        model: models.languageModel({
          model: "openai/gpt-6.1-sol",
          reasoning: "high",
          providerOrder: ["openai", "azure"],
          allowFallbacks: false,
        }),
        prompt: "Say hello.",
        maxRetries: 0,
      });

      expect(result.text).toBe("Hello.");
      expect(stub.requests).toHaveLength(1);
      expect(stub.requests[0]).toMatchObject({
        url: "https://openrouter.ai/api/v1/chat/completions",
        authorization: "Bearer test-openrouter-key",
        body: {
          model: "openai/gpt-6.1-sol",
          reasoning: { effort: "high" },
          usage: { include: true },
          provider: { order: ["openai", "azure"], allow_fallbacks: false },
        },
      });
    }).pipe(Effect.provide(OpenRouterModelsTest(stub.fetch)));
  });

  it.effect("omits reasoning and provider routing when they are not set", () => {
    const stub = stubOpenRouter([completion({ content: "Hello." }, "stop")]);

    return Effect.gen(function* () {
      const model = yield* OpenRouterModels.languageModel({ model: "openai/gpt-6.1-sol" });

      yield* generateText({ model, prompt: "Say hello.", maxRetries: 0 });

      expect(stub.requests[0]?.body).toMatchObject({ usage: { include: true } });
      expect(stub.requests[0]?.body).not.toHaveProperty("reasoning");
      expect(stub.requests[0]?.body).not.toHaveProperty("provider");
    }).pipe(Effect.provide(OpenRouterModelsTest(stub.fetch)));
  });

  it.effect("builds chat models from the AI_KEY config", () =>
    Effect.gen(function* () {
      const model = yield* OpenRouterModels.languageModel({ model: "openai/gpt-6.1-sol" });

      expect(model).toMatchObject({ provider: "openrouter", modelId: "openai/gpt-6.1-sol" });
    }).pipe(
      Effect.provide(OpenRouterModels.Default),
      Effect.withConfigProvider(ConfigProvider.fromJson({ AI_KEY: "live-key" })),
    ),
  );

  it.effect("fails to build without an AI_KEY", () =>
    Effect.gen(function* () {
      const error = yield* OpenRouterModels.languageModel({ model: "openai/gpt-6.1-sol" }).pipe(
        Effect.provide(OpenRouterModels.Default),
        Effect.flip,
      );

      expect(ConfigError.isMissingDataOnly(error)).toBe(true);
    }).pipe(Effect.withConfigProvider(ConfigProvider.fromJson({}))),
  );

  it.effect("round trips a tool call into a final answer", () => {
    const stub = stubOpenRouter([
      completion(
        {
          content: null,
          tool_calls: [
            {
              id: "call_1",
              type: "function",
              function: { name: "lookupCircle", arguments: JSON.stringify({ circleId: "c1" }) },
            },
          ],
        },
        "tool_calls",
      ),
      completion({ content: "The circle is called Launch." }, "stop"),
    ]);

    return Effect.gen(function* () {
      const models = yield* OpenRouterModels;

      const result = yield* generateText({
        model: models.languageModel({ model: "openai/gpt-6.1-sol" }),
        prompt: "What is circle c1 called?",
        tools: { lookupCircle },
        stopWhen: isStepCount(2),
        maxRetries: 0,
      });

      expect(result.text).toBe("The circle is called Launch.");
      expect(result.steps).toHaveLength(2);
      expect(stub.requests[0]?.body).toMatchObject({
        tools: [{ type: "function", function: { name: "lookupCircle" } }],
      });
      expect(stub.requests[1]?.body).toMatchObject({
        messages: [
          { role: "user" },
          {
            role: "assistant",
            tool_calls: [{ id: "call_1", function: { name: "lookupCircle" } }],
          },
          {
            role: "tool",
            tool_call_id: "call_1",
            content: JSON.stringify({ circleId: "c1", title: "Launch" }),
          },
        ],
      });
    }).pipe(Effect.provide(OpenRouterModelsTest(stub.fetch)));
  });
});

describe("openRouterCostUsd", () => {
  it.effect("reads the cost from the metadata the provider returns", () => {
    const stub = stubOpenRouter([completion({ content: "Hello." }, "stop")]);

    return Effect.gen(function* () {
      const model = yield* OpenRouterModels.languageModel({ model: "openai/gpt-6.1-sol" });

      const result = yield* generateText({ model, prompt: "Say hello.", maxRetries: 0 });

      expect(openRouterCostUsd(result.providerMetadata)).toStrictEqual(Option.some(0.000_31));
    }).pipe(Effect.provide(OpenRouterModelsTest(stub.fetch)));
  });

  it("reads the cost from a recorded metadata object", () => {
    const metadata = {
      openrouter: {
        provider: "OpenAI",
        reasoning_details: [],
        usage: {
          promptTokens: 1200,
          promptTokensDetails: { cachedTokens: 800 },
          completionTokens: 300,
          completionTokensDetails: { reasoningTokens: 120 },
          totalTokens: 1500,
          cost: 0.0042,
          costDetails: { upstreamInferenceCost: 0.004 },
        },
      },
    };

    expect(openRouterCostUsd(metadata)).toStrictEqual(Option.some(0.0042));
  });

  it("returns none for missing or invalid metadata", () => {
    expect(openRouterCostUsd(undefined)).toStrictEqual(Option.none());
    expect(openRouterCostUsd({})).toStrictEqual(Option.none());
    expect(openRouterCostUsd({ openrouter: { provider: "OpenAI" } })).toStrictEqual(Option.none());
    expect(openRouterCostUsd({ openrouter: { usage: { totalTokens: 10 } } })).toStrictEqual(
      Option.none(),
    );
    expect(openRouterCostUsd({ openrouter: { usage: { cost: "0.1" } } })).toStrictEqual(
      Option.none(),
    );
    expect(openRouterCostUsd({ openrouter: { usage: { cost: -1 } } })).toStrictEqual(Option.none());
  });
});
