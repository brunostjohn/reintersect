import type { LanguageModelV4CallOptions, LanguageModelV4Usage } from "@ai-sdk/provider";
import type { ModelDetails } from "@reintersect/effect/schema";
import type { WarmupFailureReason, WarmupSendOptions } from "./types";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { ModelCredentialsMissingError } from "@reintersect/effect/errors";
import { CredentialOwner } from "@reintersect/effect/services";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { UserModelCredentialsTestLayer } from "@reintersect/effect/test";
import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { Duration, Effect, Exit, Fiber, Layer, Option, TestClock } from "effect";
import { vi } from "vitest";
import { WarmupSendFailed } from "./types";

const stub = vi.hoisted(() => ({
  model: undefined as unknown,
  accountsListed: true,
  adapters: [] as Array<Record<string, unknown>>,
}));

vi.mock("@reintersect/effect/ai", async (importOriginal) => {
  const original = await importOriginal<typeof import("@reintersect/effect/ai")>();
  const { Cause: CauseRuntime, Effect: EffectRuntime } = await import("effect");

  return {
    ...original,
    createClaudeCode: (owner: CredentialOwner, options: Record<string, unknown>) =>
      EffectRuntime.suspend(() => {
        stub.adapters.push({ owner, ...options });

        return stub.accountsListed
          ? EffectRuntime.succeed(() => stub.model)
          : EffectRuntime.fail(new CauseRuntime.NoSuchElementException());
      }),
  };
});

const { WarmupSender, WarmupSenderLive } = await import("./sender");

const NOW = Date.parse("2026-10-02T06:00:00.000Z");

const NOW_SECONDS = NOW / 1000;

const USER_ID = "user-1";

const ACCOUNT_ID = "auth-1";

const MODEL: ModelDetails = {
  provider: "AnthropicClaudeCode",
  id: "claude-haiku-5",
  displayName: "Haiku 5",
  createdAt: "2026-05-01T00:00:00Z",
};

const SEND: WarmupSendOptions = {
  userId: USER_ID,
  provider: ModelProvider.AnthropicClaudeCode,
  accountId: ACCOUNT_ID,
  model: MODEL,
  reasoningEffort: undefined,
};

const USAGE: LanguageModelV4Usage = {
  inputTokens: { total: 12, noCache: 12, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 2, text: 2, reasoning: 0 },
};

const TestLayer = WarmupSenderLive.pipe(
  Layer.provide(
    Layer.mergeAll(
      Layer.succeed(RedisClientService, {} as never),
      KeyValueStore.layerMemory,
      UserModelCredentialsTestLayer,
    ),
  ),
);

const respondWith = (headers: Record<string, string>) =>
  new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text" as const, text: "OK" }],
      finishReason: { unified: "stop" as const, raw: "stop" },
      usage: USAGE,
      warnings: [],
      response: { headers },
    }),
  });

const rejectWith = (error: unknown) =>
  new MockLanguageModelV4({ doGenerate: () => Promise.reject(error) });

const arrange = (model: MockLanguageModelV4) =>
  Effect.gen(function* () {
    stub.model = model;
    stub.accountsListed = true;
    stub.adapters = [];

    yield* TestClock.setTime(NOW);
  });

const send = Effect.flatMap(WarmupSender, (sender) => sender.send(SEND));

const failedWith = (reason: WarmupFailureReason, status: Option.Option<number>) =>
  Exit.fail(new WarmupSendFailed({ reason, status }));

describe("WarmupSenderLive", () => {
  it.effect("returns the response headers from a send pinned to the account", () => {
    const model = respondWith({ "anthropic-ratelimit-unified-5h-reset": String(NOW_SECONDS) });

    return Effect.gen(function* () {
      yield* arrange(model);

      const sent = yield* send;

      expect(sent.sentAt).toBe(NOW);
      expect(sent.headers).toBeInstanceOf(Headers);
      expect(sent.headers.get("anthropic-ratelimit-unified-5h-reset")).toBe(String(NOW_SECONDS));
      expect(stub.adapters).toMatchObject([
        { owner: CredentialOwner.User({ userId: USER_ID }), accountId: ACCOUNT_ID },
      ]);
      expect((model.doGenerateCalls[0] as LanguageModelV4CallOptions).maxOutputTokens).toBe(16);
    }).pipe(Effect.provide(TestLayer));
  });

  it.effect("asks for credentials when the member has no account to send from", () =>
    Effect.gen(function* () {
      yield* arrange(respondWith({}));

      stub.accountsListed = false;

      expect(yield* Effect.exit(send)).toStrictEqual(
        failedWith("credentials_missing", Option.none()),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("asks for credentials when the pinned account has none", () =>
    Effect.gen(function* () {
      yield* arrange(
        rejectWith(
          new ModelCredentialsMissingError({ provider: ModelProvider.AnthropicClaudeCode }),
        ),
      );

      expect(yield* Effect.exit(send)).toStrictEqual(
        failedWith("credentials_missing", Option.none()),
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("reads a five-hour 429 as the session limit", () =>
    Effect.gen(function* () {
      yield* arrange(
        rejectWith(
          new APICallError({
            message: "rate limited",
            url: "https://api.anthropic.com/v1/messages",
            requestBodyValues: {},
            statusCode: 429,
            responseHeaders: {
              "anthropic-ratelimit-unified-status": "rejected",
              "anthropic-ratelimit-unified-reset": String(NOW_SECONDS + 3600),
              "anthropic-ratelimit-unified-representative-claim": "five_hour",
            },
          }),
        ),
      );

      expect(yield* Effect.exit(send)).toStrictEqual(failedWith("session_limit", Option.some(429)));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("reports a timeout once the send outlives its minute", () =>
    Effect.gen(function* () {
      yield* arrange(new MockLanguageModelV4({ doGenerate: () => new Promise<never>(() => {}) }));

      const fiber = yield* Effect.fork(send);

      yield* TestClock.adjust(Duration.seconds(60));

      expect(yield* Fiber.await(fiber)).toStrictEqual(failedWith("timeout", Option.none()));
    }).pipe(Effect.provide(TestLayer)),
  );
});
