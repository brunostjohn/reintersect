import type { ModelProvider } from "@reintersect/database";
import type { AiGenerationCause } from "#errors/index";
import { Duration, Match, Option, Schema } from "effect";
import { AIProviderCause } from "#errors/index";
import { classifyAnthropicFailure } from "./anthropic";
import { classifyCodexFailure } from "./codex";
import { readProviderFailure } from "./types";

export * from "./types";

export const RETRYABLE_RATE_LIMIT_CEILING = Duration.seconds(30);

export interface ClassifyProviderFailureOptions {
  readonly error: unknown;
  readonly provider: ModelProvider;
  readonly now: number;
}

export const classifyProviderFailure = ({
  error,
  provider,
  now,
}: ClassifyProviderFailureOptions): Option.Option<AIProviderCause> =>
  Option.map(readProviderFailure(error), (failure) =>
    provider === "AnthropicClaudeCode"
      ? classifyAnthropicFailure(failure, now)
      : classifyCodexFailure(failure, now),
  );

export interface ClassifyGenerationCauseOptions {
  readonly cause: AiGenerationCause;
  readonly provider: ModelProvider;
  readonly now: number;
}

export const classifyGenerationCause = ({
  cause,
  provider,
  now,
}: ClassifyGenerationCauseOptions): Option.Option<AIProviderCause> =>
  Option.liftPredicate(cause, Schema.is(AIProviderCause)).pipe(
    Option.orElse(() =>
      Option.fromNullable(
        "originalError" in cause ? Option.getOrUndefined(cause.originalError) : undefined,
      ).pipe(Option.flatMap((error) => classifyProviderFailure({ error, provider, now }))),
    ),
  );

export const providerFailureRetryDelay = (
  cause: AIProviderCause,
): Option.Option<Duration.Duration> =>
  Match.value(cause).pipe(
    Match.tag("AIProviderOverloadedCause", ({ retryAfterMillis }) =>
      Option.map(retryAfterMillis, Duration.millis),
    ),
    Match.tag("AIProviderRateLimitedCause", ({ retryAfterMillis }) =>
      Option.map(retryAfterMillis, Duration.millis),
    ),
    Match.orElse(() => Option.none<Duration.Duration>()),
  );

export const isRetryableProviderFailure = (cause: AIProviderCause) =>
  Match.value(cause).pipe(
    Match.tag("AIProviderOverloadedCause", () => true),
    Match.tag("AIProviderUnavailableCause", () => true),
    Match.tag("AIProviderRateLimitedCause", ({ retryAfterMillis }) =>
      Option.exists(
        retryAfterMillis,
        (millis) => millis <= Duration.toMillis(RETRYABLE_RATE_LIMIT_CEILING),
      ),
    ),
    Match.orElse(() => false),
  );
