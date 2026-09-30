import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database/browser";
import {
  AIProviderOverloadedCause,
  AIProviderUsageLimitReachedCause,
  AiGenerationError,
  LocalModelCredentialsStaleError,
} from "@reintersect/effect/errors";
import { Effect, Option } from "effect";
import {
  isMemoryEvalStaleCredentials,
  isMemoryEvalUsageLimit,
  MEMORY_EVAL_NO_HALT,
  makeMemoryEvalHalt,
  memoryEvalHaltReason,
  memoryEvalUsageLimitFallback,
} from "#evals/memory/runs/halt";

const RESETS_AT_MS = 1_800_000_000_000;

const usageLimitError = () =>
  new AiGenerationError({
    cause: new AIProviderUsageLimitReachedCause({
      provider: ModelProvider.AnthropicClaudeCode,
      window: "five-hour",
      scope: "account",
      planType: Option.some("max"),
      resetsAt: Option.some(RESETS_AT_MS),
      promoMessage: Option.none(),
      accountsExhausted: Option.none(),
      originalError: Option.none(),
      message: "the five-hour window is exhausted",
    }),
  });

const overloadedError = () =>
  new AiGenerationError({
    cause: new AIProviderOverloadedCause({
      provider: ModelProvider.OpenAICodex,
      status: Option.some(529),
      retryAfterMillis: Option.none(),
      originalError: Option.none(),
      message: "the provider is overloaded",
    }),
  });

describe("memory eval halt classification", () => {
  it("matches a usage limit reached cause and nothing else", () => {
    expect(isMemoryEvalUsageLimit(usageLimitError())).toBe(true);
    expect(isMemoryEvalUsageLimit(overloadedError())).toBe(false);
    expect(isMemoryEvalUsageLimit(new Error("boom"))).toBe(false);
  });

  it("matches stale local credentials and nothing else", () => {
    expect(
      isMemoryEvalStaleCredentials(
        new LocalModelCredentialsStaleError({ provider: ModelProvider.OpenAICodex }),
      ),
    ).toBe(true);
    expect(isMemoryEvalStaleCredentials(usageLimitError())).toBe(false);
  });

  it("reads the provider, the message and the reset instant off a usage limit", () => {
    expect(Option.getOrNull(memoryEvalHaltReason(usageLimitError()))).toEqual({
      kind: "usage_limit",
      provider: ModelProvider.AnthropicClaudeCode,
      message: "the five-hour window is exhausted",
      resetsAt: new Date(RESETS_AT_MS),
    });
  });

  it("reports stale credentials without a reset instant", () => {
    const reason = Option.getOrNull(
      memoryEvalHaltReason(
        new LocalModelCredentialsStaleError({ provider: ModelProvider.OpenAICodex }),
      ),
    );

    expect(reason?.kind).toBe("stale_credentials");
    expect(reason?.provider).toBe(ModelProvider.OpenAICodex);
    expect(reason?.resetsAt).toBeNull();
  });

  it("leaves every other failure unclassified", () => {
    expect(Option.isNone(memoryEvalHaltReason(overloadedError()))).toBe(true);
    expect(Option.isNone(memoryEvalHaltReason("usage limit"))).toBe(true);
  });

  it("names the provider when a subscription call falls back on a usage limit", () => {
    expect(memoryEvalUsageLimitFallback(ModelProvider.AnthropicClaudeCode)).toEqual({
      kind: "usage_limit",
      provider: ModelProvider.AnthropicClaudeCode,
      message: "the AnthropicClaudeCode call fell back to OpenRouter on a usage limit",
      resetsAt: null,
    });
  });
});

describe("makeMemoryEvalHalt", () => {
  it.effect("starts unhalted and reports the signalled reason", () =>
    Effect.gen(function* () {
      const halt = yield* makeMemoryEvalHalt();

      expect(Option.isNone(yield* halt.check)).toBe(true);

      yield* halt.signal(memoryEvalUsageLimitFallback(ModelProvider.OpenAICodex));

      expect(Option.getOrNull(yield* halt.check)?.provider).toBe(ModelProvider.OpenAICodex);
    }),
  );

  it.effect("keeps the first reason when a later call signals again", () =>
    Effect.gen(function* () {
      const halt = yield* makeMemoryEvalHalt();

      yield* halt.signal(memoryEvalUsageLimitFallback(ModelProvider.AnthropicClaudeCode));
      yield* halt.signal(memoryEvalUsageLimitFallback(ModelProvider.OpenAICodex));

      expect(Option.getOrNull(yield* halt.check)?.provider).toBe(ModelProvider.AnthropicClaudeCode);
    }),
  );

  it.effect("never halts through the no-op halt", () =>
    Effect.gen(function* () {
      yield* MEMORY_EVAL_NO_HALT.signal(
        memoryEvalUsageLimitFallback(ModelProvider.AnthropicClaudeCode),
      );

      expect(Option.isNone(yield* MEMORY_EVAL_NO_HALT.check)).toBe(true);
    }),
  );
});
