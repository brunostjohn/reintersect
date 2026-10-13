import type { MemorySourceMode } from "@reintersect/agent-memory";
import type { ModelDetails } from "@reintersect/effect/schema";
import type { LanguageModelUsage } from "ai";
import type { MemorySubscriptionRoute } from "#memory/subscriptionExtraction";
import type { MemorySubscriptionServices } from "#memory/types";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { checkForAIErrorAndReturnTheRightCause } from "@reintersect/effect/ai";
import { AiGenerateTextCause, AiGenerationError } from "@reintersect/effect/errors";
import { AiObservabilityDisabled, RedisClientService } from "@reintersect/effect/services";
import { UserModelCredentialsTestLayer } from "@reintersect/effect/test";
import { APICallError, NoObjectGeneratedError, RetryError } from "ai";
import { Duration, Effect, Fiber, Layer, Option, TestClock } from "effect";
import { vi } from "vitest";
import { generateSubscriptionMemoryExtraction } from "#memory/subscriptionExtraction";

const subscriptionMocks = vi.hoisted(() => ({
  calls: [] as string[],
  outcomes: [] as ReadonlyArray<unknown>,
}));

vi.mock("#ai/subscription/generateObject", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    generateSubscriptionObject: ({ prompt }: { readonly prompt: string }) =>
      EffectRuntime.suspend(() => {
        subscriptionMocks.calls.push(prompt);
        const next = subscriptionMocks.outcomes[subscriptionMocks.calls.length - 1];

        return next instanceof Error ? EffectRuntime.fail(next) : EffectRuntime.succeed(next);
      }),
  };
});

const MODEL: ModelDetails = {
  provider: ModelProvider.OpenAICodex,
  id: "gpt-5.6-luna",
  displayName: "GPT-5.6-Luna",
  maxOutputTokens: 32_000,
  reasoningEfforts: ["low", "medium", "high"],
};

const route = Effect.map(
  Effect.context<MemorySubscriptionServices>(),
  (services): MemorySubscriptionRoute => ({
    kind: "subscription",
    userId: "usr_1",
    modelProvider: ModelProvider.OpenAICodex,
    model: MODEL,
    reasoningEffort: "low",
    services,
  }),
);

const MODE: MemorySourceMode = { personalExtraction: true, sourceKind: "agent_chat" };

const WIRE = {
  memories: [
    {
      text: "Bruno keeps pull requests under 750 lines of source and splits them otherwise.",
      kind: "preference" as const,
      scope: { kind: "member" as const, memberHandle: "m1" },
      aboutMember: "m1",
      validUntil: null,
      operation: "add" as const,
      supersedes: null,
      sources: [{ messageHandle: "s1", quote: null }],
      salience: "detail",
      entities: [],
      relations: [],
    },
  ],
};

const SUCCESS = {
  value: WIRE,
  usage: { inputTokens: 128, outputTokens: 64, cacheReportingExclusive: false },
  durationMs: 42,
};

interface FailureFixture {
  readonly status?: number;
  readonly headers?: Record<string, string>;
  readonly body?: string;
}

const apiCallError = ({ status, headers, body }: FailureFixture) =>
  new APICallError({
    message: "call failed",
    url: "https://chatgpt.com/backend-api/codex/responses",
    requestBodyValues: {},
    statusCode: status,
    responseHeaders: headers,
    responseBody: body,
  });

const providerFailure = (fixture: FailureFixture) =>
  new AiGenerationError({
    cause: checkForAIErrorAndReturnTheRightCause(
      apiCallError(fixture),
      new AiGenerateTextCause({ message: "Failed to generate text", originalError: Option.none() }),
    ),
  });

const retriedProviderFailure = (fixture: FailureFixture) =>
  new AiGenerationError({
    cause: checkForAIErrorAndReturnTheRightCause(
      new RetryError({
        message: "Failed after 3 attempts",
        reason: "maxRetriesExceeded",
        errors: [apiCallError(fixture)],
      }),
      new AiGenerateTextCause({ message: "Failed to generate text", originalError: Option.none() }),
    ),
  });

const NO_OBJECT_USAGE: LanguageModelUsage = {
  inputTokens: 128,
  inputTokenDetails: { noCacheTokens: 128, cacheReadTokens: 0, cacheWriteTokens: 0 },
  outputTokens: 64,
  outputTokenDetails: { textTokens: 40, reasoningTokens: 24 },
  totalTokens: 192,
};

const invalidOutputFailure = () =>
  new AiGenerationError({
    cause: checkForAIErrorAndReturnTheRightCause(
      new NoObjectGeneratedError({
        message: "No object generated: response did not match schema.",
        response: { id: "gen-1", timestamp: new Date(0), modelId: MODEL.id },
        usage: NO_OBJECT_USAGE,
        finishReason: "stop",
      }),
      new AiGenerateTextCause({ message: "Failed to generate text", originalError: Option.none() }),
    ),
  });

const OVERLOADED = { status: 529 };
const RATE_LIMITED_SOON = { status: 429, headers: { "retry-after": "10" } };
const RATE_LIMITED_LATE = { status: 429, headers: { "retry-after": "120" } };
const USAGE_LIMIT = {
  status: 429,
  headers: { "x-codex-rate-limit-reached-type": "usage_limit_reached" },
};
const CREDENTIALS_REJECTED = { status: 401 };
const BILLING = { status: 402, body: '{"error":{"type":"credits_depleted"}}' };
const REQUEST_REJECTED = { status: 400 };

const TestLayer = Layer.mergeAll(
  AiObservabilityDisabled,
  Layer.succeed(RedisClientService, {} as never),
  KeyValueStore.layerMemory,
  UserModelCredentialsTestLayer,
);

const run = (outcomes: ReadonlyArray<unknown>) =>
  Effect.gen(function* () {
    const resolved = yield* route;

    subscriptionMocks.calls.length = 0;
    subscriptionMocks.outcomes = outcomes;

    const fiber = yield* Effect.fork(
      generateSubscriptionMemoryExtraction({
        call: "initial",
        mode: MODE,
        prompt: { instructions: "Extract the memories.", input: "\n\n{}" },
        route: resolved,
      }).pipe(Effect.either),
    );

    yield* TestClock.adjust(Duration.seconds(45));

    return yield* Fiber.join(fiber);
  }).pipe(Effect.provide(TestLayer));

describe("generateSubscriptionMemoryExtraction", () => {
  it.effect("returns the wire and a subscription call record", () =>
    Effect.gen(function* () {
      const result = yield* run([SUCCESS]);

      expect(subscriptionMocks.calls).toEqual(["Extract the memories.\n\n{}"]);
      expect(result).toMatchObject({
        right: {
          call: "initial",
          route: "subscription",
          provider: ModelProvider.OpenAICodex,
          model: "gpt-5.6-luna",
          reasoningEffort: "low",
          costUsd: null,
          durationMs: 42,
          fallbackReason: undefined,
          wire: WIRE,
        },
      });
    }),
  );

  it.effect("retries an overloaded provider and keeps the recovered result", () =>
    Effect.gen(function* () {
      const result = yield* run([providerFailure(OVERLOADED), SUCCESS]);

      expect(subscriptionMocks.calls).toHaveLength(2);
      expect(result._tag).toBe("Right");
    }),
  );

  it.effect("retries a rate limit that clears inside the ceiling", () =>
    Effect.gen(function* () {
      const result = yield* run([providerFailure(RATE_LIMITED_SOON), SUCCESS]);

      expect(subscriptionMocks.calls).toHaveLength(2);
      expect(result._tag).toBe("Right");
    }),
  );

  it.effect("gives up on a rate limit that lasts past the ceiling", () =>
    Effect.gen(function* () {
      const result = yield* run([providerFailure(RATE_LIMITED_LATE), SUCCESS]);

      expect(subscriptionMocks.calls).toHaveLength(1);
      expect(result).toMatchObject({ left: { reason: "rate_limited", retryable: false } });
    }),
  );

  it.effect("stops at a reached usage limit without spending another call", () =>
    Effect.gen(function* () {
      const result = yield* run([providerFailure(USAGE_LIMIT), SUCCESS]);

      expect(subscriptionMocks.calls).toHaveLength(1);
      expect(result).toMatchObject({ left: { reason: "usage_limit", retryable: false } });
    }),
  );

  it.effect("stops when the provider rejects the stored credentials", () =>
    Effect.gen(function* () {
      const result = yield* run([providerFailure(CREDENTIALS_REJECTED), SUCCESS]);

      expect(subscriptionMocks.calls).toHaveLength(1);
      expect(result).toMatchObject({ left: { reason: "credentials_rejected" } });
    }),
  );

  it.effect("stops when the plan does not cover the request", () =>
    Effect.gen(function* () {
      const result = yield* run([providerFailure(BILLING), SUCCESS]);

      expect(subscriptionMocks.calls).toHaveLength(1);
      expect(result).toMatchObject({ left: { reason: "billing" } });
    }),
  );

  it.effect("stops when the provider rejects the request itself", () =>
    Effect.gen(function* () {
      const result = yield* run([providerFailure(REQUEST_REJECTED), SUCCESS]);

      expect(subscriptionMocks.calls).toHaveLength(1);
      expect(result).toMatchObject({ left: { reason: "request_rejected" } });
    }),
  );

  it.effect("reports an output the wire schema rejects without retrying", () =>
    Effect.gen(function* () {
      const result = yield* run([invalidOutputFailure(), SUCCESS]);

      expect(subscriptionMocks.calls).toHaveLength(1);
      expect(result).toMatchObject({ left: { reason: "invalid_output" } });
    }),
  );

  it.effect("classifies a failure the provider SDK already retried and wrapped", () =>
    Effect.gen(function* () {
      const result = yield* run([retriedProviderFailure(OVERLOADED), SUCCESS]);

      expect(subscriptionMocks.calls).toHaveLength(2);
      expect(result._tag).toBe("Right");
    }),
  );

  it.effect("reports exhausted retries after the second overload", () =>
    Effect.gen(function* () {
      const result = yield* run([providerFailure(OVERLOADED), providerFailure(OVERLOADED)]);

      expect(subscriptionMocks.calls).toHaveLength(2);
      expect(result).toMatchObject({ left: { reason: "retries_exhausted", retryable: false } });
    }),
  );
});
