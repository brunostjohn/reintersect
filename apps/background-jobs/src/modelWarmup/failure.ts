import type { AIProviderCause, AIProviderLimitWindow } from "@reintersect/effect/errors";
import type { GenerationFailureOptions, ModelWarmupOutcome, WarmupFailureReason } from "./types";
import {
  classifyProviderFailure,
  isRetryableProviderFailure,
  readProviderFailure,
} from "@reintersect/effect/ai";
import { Array, Match, Option, Predicate, pipe } from "effect";
import { WarmupSendFailed } from "./types";

const ORIGINAL_ERROR_REASONS = [
  ["ModelCredentialsMissingError", "credentials_missing"],
  ["LocalModelCredentialsUnreadableError", "credentials_missing"],
  ["UserModelCredentialsAdapterError", "credentials_rejected"],
  ["LocalModelCredentialsStaleError", "credentials_rejected"],
  ["UserModelCredentialsProviderError", "unavailable"],
] as const;

const TRANSIENT_REASONS: ReadonlyArray<WarmupFailureReason> = [
  "rate_limited",
  "overloaded",
  "unavailable",
  "network",
];

const FAILURE_OUTCOMES: Record<WarmupFailureReason, ModelWarmupOutcome> = {
  credentials_missing: "NeedsReconnect",
  credentials_rejected: "NeedsReconnect",
  session_limit: "AlreadyRunning",
  usage_limit: "Limited",
  billing: "Limited",
  rate_limited: "Failed",
  overloaded: "Failed",
  unavailable: "Failed",
  network: "Failed",
  timeout: "Unverified",
  rejected: "Failed",
  unknown: "Failed",
};

const limitReason = (window: AIProviderLimitWindow) =>
  window === "five-hour" ? ("session_limit" as const) : ("usage_limit" as const);

const providerCauseReason = (cause: AIProviderCause) =>
  Match.value(cause).pipe(
    Match.withReturnType<WarmupFailureReason>(),
    Match.tag("AIProviderCredentialsRejectedCause", () => "credentials_rejected"),
    Match.tag("AIProviderUsageLimitReachedCause", ({ window }) => limitReason(window)),
    Match.tag("AIProviderBillingCause", () => "billing"),
    Match.tag("AIProviderRateLimitedCause", (rateLimited) =>
      isRetryableProviderFailure(rateLimited) ? "rate_limited" : limitReason(rateLimited.window),
    ),
    Match.tag("AIProviderOverloadedCause", () => "overloaded"),
    Match.tag("AIProviderUnavailableCause", () => "unavailable"),
    Match.tag("AIProviderRequestRejectedCause", () => "rejected"),
    Match.exhaustive,
  );

const taggedReason = (error: unknown) =>
  pipe(
    ORIGINAL_ERROR_REASONS,
    Array.findFirst(([tag]) => Predicate.isTagged(error, tag)),
    Option.map(([, reason]) => reason),
    Option.getOrElse(() => "unknown" as const),
  );

export const generationFailure = ({ cause, provider, now }: GenerationFailureOptions) => {
  const error = "originalError" in cause ? Option.getOrUndefined(cause.originalError) : undefined;

  return Option.match(readProviderFailure(error), {
    onNone: () => new WarmupSendFailed({ reason: taggedReason(error), status: Option.none() }),
    onSome: ({ status }) =>
      new WarmupSendFailed({
        reason: Option.match(status, {
          onNone: () => "network",
          onSome: () =>
            Option.match(classifyProviderFailure({ error, provider, now }), {
              onNone: () => "unknown",
              onSome: providerCauseReason,
            }),
        }),
        status,
      }),
  });
};

export const failureOutcome = ({ reason }: WarmupSendFailed) => FAILURE_OUTCOMES[reason];

export const isTransientFailure = ({ reason }: WarmupSendFailed) =>
  Array.contains(TRANSIENT_REASONS, reason);
