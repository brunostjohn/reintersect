import type { MemorySourceMode } from "@reintersect/agent-memory";
import type { ModelProvider } from "@reintersect/database";
import type {
  AIProviderCause,
  AiGenerationCause,
  AiGenerationError,
} from "@reintersect/effect/errors";
import type { MemoryGenerationCall } from "#memory/observability";
import type { MemoryModelRoute, MemorySubscriptionFallbackReason } from "#memory/types";
import { EXTRACTION_PROMPT_VERSION, MemoryExtractionWireSchema } from "@reintersect/agent-memory";
import {
  classifyGenerationCause,
  classifyProviderFailure,
  isRetryableProviderFailure,
  providerFailureRetryDelay,
} from "@reintersect/effect/ai";
import { RetryError } from "ai";
import { Array, Clock, Duration, Effect, Match, Option, Schedule, Schema } from "effect";
import { generateSubscriptionObject } from "#ai/subscription/generateObject";
import { MEMORY_EXTRACTION_TIMEOUT } from "#memory/modelTimeouts";
import { memoryGenerationProperties } from "#memory/observability";
import { MEMORY_SUBSCRIPTION_FALLBACK_REASONS } from "#memory/types";

export type MemorySubscriptionRoute = Extract<MemoryModelRoute, { readonly kind: "subscription" }>;

class MemorySubscriptionCallFailed extends Schema.TaggedError<MemorySubscriptionCallFailed>()(
  "MemorySubscriptionCallFailed",
  {
    reason: Schema.Literal(...MEMORY_SUBSCRIPTION_FALLBACK_REASONS),
    retryable: Schema.Boolean,
    retryAfterMillis: Schema.Option(Schema.Number),
    message: Schema.String,
  },
) {}

const MEMORY_SUBSCRIPTION_RETRY_BASE = Duration.seconds(1);
const MEMORY_SUBSCRIPTION_RETRY_DELAY_CAP = Duration.seconds(8);
const MEMORY_SUBSCRIPTION_MAX_RETRIES = 1;

const INVALID_OUTPUT_CAUSE_TAGS = [
  "AINoObjectGeneratedErrorCause",
  "AITypeValidationErrorCause",
] as const satisfies ReadonlyArray<AiGenerationCause["_tag"]>;

const providerDelaySchedule = Schedule.identity<MemorySubscriptionCallFailed>().pipe(
  Schedule.addDelay(({ retryAfterMillis }) =>
    Option.getOrElse(Option.map(retryAfterMillis, Duration.millis), () => Duration.zero),
  ),
);

const MEMORY_SUBSCRIPTION_RETRY = Schedule.exponential(MEMORY_SUBSCRIPTION_RETRY_BASE).pipe(
  Schedule.union(Schedule.spaced(MEMORY_SUBSCRIPTION_RETRY_DELAY_CAP)),
  Schedule.jitteredWith({ min: 0.8, max: 1.2 }),
  Schedule.intersect(Schedule.recurs(MEMORY_SUBSCRIPTION_MAX_RETRIES)),
  Schedule.intersect(providerDelaySchedule),
);

interface SubscriptionFailureOutcome {
  readonly reason: MemorySubscriptionFallbackReason;
  readonly retryable: boolean;
}

const providerCauseFailure = (cause: AIProviderCause) => {
  const retryAfterMillis = Option.map(providerFailureRetryDelay(cause), Duration.toMillis);
  const failed = ({ reason, retryable }: SubscriptionFailureOutcome) =>
    new MemorySubscriptionCallFailed({
      reason,
      retryable,
      retryAfterMillis,
      message: cause.message,
    });

  return Match.value(cause).pipe(
    Match.tag("AIProviderOverloadedCause", () => failed({ reason: "overloaded", retryable: true })),
    Match.tag("AIProviderUnavailableCause", () =>
      failed({ reason: "unclassified", retryable: true }),
    ),
    Match.tag("AIProviderRateLimitedCause", (rateLimited) =>
      failed({ reason: "rate_limited", retryable: isRetryableProviderFailure(rateLimited) }),
    ),
    Match.tag("AIProviderUsageLimitReachedCause", () =>
      failed({ reason: "usage_limit", retryable: false }),
    ),
    Match.tag("AIProviderCredentialsRejectedCause", () =>
      failed({ reason: "credentials_rejected", retryable: false }),
    ),
    Match.tag("AIProviderBillingCause", () => failed({ reason: "billing", retryable: false })),
    Match.tag("AIProviderRequestRejectedCause", () =>
      failed({ reason: "request_rejected", retryable: false }),
    ),
    Match.exhaustive,
  );
};

interface ClassifySubscriptionFailureOptions {
  readonly cause: AiGenerationCause;
  readonly provider: ModelProvider;
  readonly now: number;
}

const retriedProviderCause = ({ cause, provider, now }: ClassifySubscriptionFailureOptions) =>
  cause._tag === "AIRetryErrorCause"
    ? Option.flatMap(cause.originalError, (error) =>
        RetryError.isInstance(error)
          ? classifyProviderFailure({ error: error.lastError, provider, now })
          : Option.none<AIProviderCause>(),
      )
    : Option.none<AIProviderCause>();

const classifySubscriptionFailure = ({
  cause,
  provider,
  now,
}: ClassifySubscriptionFailureOptions) =>
  Array.contains(INVALID_OUTPUT_CAUSE_TAGS, cause._tag)
    ? new MemorySubscriptionCallFailed({
        reason: "invalid_output",
        retryable: false,
        retryAfterMillis: Option.none(),
        message: "The subscription model returned an extraction the wire schema rejected",
      })
    : Option.match(
        Option.orElse(classifyGenerationCause({ cause, provider, now }), () =>
          retriedProviderCause({ cause, provider, now }),
        ),
        {
          onNone: () =>
            new MemorySubscriptionCallFailed({
              reason: "unclassified",
              retryable: false,
              retryAfterMillis: Option.none(),
              message: "The subscription model call failed without a classified provider cause",
            }),
          onSome: providerCauseFailure,
        },
      );

export interface WithSubscriptionFailureOptions {
  readonly provider: ModelProvider;
  readonly startMessage: string;
  readonly timeout: Duration.Duration;
  readonly timeoutMessage: string;
}

const isGenerationError = (error: { readonly _tag: string }): error is AiGenerationError =>
  error._tag === "AiGenerationError";

export const withSubscriptionFailure =
  ({ provider, startMessage, timeout, timeoutMessage }: WithSubscriptionFailureOptions) =>
  <A, E extends { readonly _tag: string }, R>(attempt: Effect.Effect<A, E, R>) =>
    attempt.pipe(
      Effect.catchAll((error) =>
        Effect.gen(function* () {
          if (!isGenerationError(error)) {
            yield* Effect.logWarning(startMessage, error);

            return yield* new MemorySubscriptionCallFailed({
              reason: "unclassified",
              retryable: false,
              retryAfterMillis: Option.none(),
              message: "The subscription model adapter could not be prepared",
            });
          }

          const now = yield* Clock.currentTimeMillis;

          return yield* classifySubscriptionFailure({ cause: error.cause, provider, now });
        }),
      ),
      Effect.timeout(timeout),
      Effect.catchTag("TimeoutException", () =>
        Effect.fail(
          new MemorySubscriptionCallFailed({
            reason: "unclassified",
            retryable: true,
            retryAfterMillis: Option.none(),
            message: timeoutMessage,
          }),
        ),
      ),
      Effect.tapError(({ reason, retryable }) =>
        Effect.annotateCurrentSpan({
          "memory.subscription.failure_reason": reason,
          "memory.subscription.retryable": retryable,
        }),
      ),
      Effect.retry({ schedule: MEMORY_SUBSCRIPTION_RETRY, while: (failure) => failure.retryable }),
      Effect.catchIf(
        (failure) => failure.retryable,
        (failure) =>
          Effect.fail(
            new MemorySubscriptionCallFailed({
              reason: "retries_exhausted",
              retryable: false,
              retryAfterMillis: failure.retryAfterMillis,
              message: failure.message,
            }),
          ),
      ),
    );

export interface GenerateSubscriptionMemoryExtractionOptions {
  readonly call: MemoryGenerationCall;
  readonly mode: MemorySourceMode;
  readonly prompt: string;
  readonly route: MemorySubscriptionRoute;
}

export const generateSubscriptionMemoryExtraction = Effect.fn("memory.extraction.subscription")(
  function* ({ call, mode, prompt, route }: GenerateSubscriptionMemoryExtractionOptions) {
    const { durationMs, usage, value } = yield* generateSubscriptionObject({
      instructions: undefined,
      model: route.model,
      modelProvider: route.modelProvider,
      prompt,
      promptRef: { name: `memory-extraction-${call}`, version: EXTRACTION_PROMPT_VERSION },
      properties: memoryGenerationProperties({
        stage: "extraction",
        call,
        promptVersion: EXTRACTION_PROMPT_VERSION,
        reasoningEffort: route.reasoningEffort,
        mode: mode.personalExtraction ? "personal" : "work",
        sourceKind: mode.sourceKind,
      }),
      reasoningEffort: route.reasoningEffort,
      schema: MemoryExtractionWireSchema,
      spanName: `memory_extraction_${call}`,
      timeout: MEMORY_EXTRACTION_TIMEOUT,
      userId: route.userId,
    }).pipe(
      withSubscriptionFailure({
        provider: route.modelProvider,
        startMessage: "The subscription memory extraction call could not start",
        timeout: MEMORY_EXTRACTION_TIMEOUT,
        timeoutMessage: "The subscription model call ran past the extraction timeout",
      }),
    );

    return {
      call,
      route: "subscription" as const,
      provider: route.modelProvider,
      model: route.model.id,
      reasoningEffort: route.reasoningEffort,
      usage,
      costUsd: null,
      durationMs,
      fallbackReason: undefined,
      promptVersion: EXTRACTION_PROMPT_VERSION,
      wire: value,
    };
  },
);
