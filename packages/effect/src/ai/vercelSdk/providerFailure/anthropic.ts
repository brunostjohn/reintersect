import type { AIProviderLimitWindow } from "#errors/index";
import type { ProviderFailure } from "./types";
import { ModelProvider } from "@reintersect/database";
import { Array, Option, Order, pipe, Record } from "effect";
import {
  AIProviderBillingCause,
  AIProviderCredentialsRejectedCause,
  AIProviderOverloadedCause,
  AIProviderRateLimitedCause,
  AIProviderRequestRejectedCause,
  AIProviderUnavailableCause,
  AIProviderUsageLimitReachedCause,
} from "#errors/index";
import {
  exhaustedAccounts,
  hasStatus,
  header,
  millisUntil,
  numericHeader,
  projectProviderFailure,
  providerFailureText,
  retryAfterMillis,
  statusAtLeast,
} from "./types";

const ERROR_TYPES = [
  "invalid_request_error",
  "authentication_error",
  "billing_error",
  "permission_error",
  "not_found_error",
  "request_too_large",
  "rate_limit_error",
  "timeout_error",
  "api_error",
  "overloaded_error",
] as const;

const REVOKED_MARKER = "OAuth token has been revoked";

const CREDIT_MARKERS = ["credits_required", "usage credits", "extra usage is required"];

const CLAIM_WINDOWS: { readonly [claim: string]: AIProviderLimitWindow } = {
  five_hour: "five-hour",
  seven_day: "seven-day",
  seven_day_opus: "seven-day-opus",
  seven_day_sonnet: "seven-day-sonnet",
  seven_day_overage_included: "seven-day",
  overage: "overage",
};

const ACCOUNT_WINDOWS = ["5h", "7d"];

const MODEL_WINDOW_STATUS = /^anthropic-ratelimit-unified-(7d_[^-]+)-status$/;

const compactTypeKeys = (body: string) => body.replace(/"type"\s*:\s*"/g, '"type":"');

const errorType = (failure: ProviderFailure) => {
  const body = compactTypeKeys(failure.body);

  return Array.findFirst(ERROR_TYPES, (type) => body.includes(`"type":"${type}"`));
};

const claimWindow = (failure: ProviderFailure): AIProviderLimitWindow =>
  header(failure, "anthropic-ratelimit-unified-representative-claim").pipe(
    Option.flatMap((claim) => Record.get(CLAIM_WINDOWS, claim)),
    Option.getOrElse(() => "unknown" as const),
  );

const resetsAt = (failure: ProviderFailure) =>
  numericHeader(failure, "anthropic-ratelimit-unified-reset");

const windowRejected = (failure: ProviderFailure, window: string) =>
  Option.contains(header(failure, `anthropic-ratelimit-unified-${window}-status`), "rejected");

const rejectedModelWindows = (failure: ProviderFailure) =>
  pipe(
    Array.fromIterable(failure.headers.keys()),
    Array.filterMap((name) =>
      Option.fromNullable(MODEL_WINDOW_STATUS.exec(name)).pipe(
        Option.flatMap((match) => Array.get(match, 1)),
      ),
    ),
    Array.filter((window) => windowRejected(failure, window)),
  );

const latestReset = (failure: ProviderFailure, windows: readonly string[]) =>
  pipe(
    windows,
    Array.filterMap((window) =>
      numericHeader(failure, `anthropic-ratelimit-unified-${window}-reset`),
    ),
    Array.match({
      onEmpty: () => Option.none<number>(),
      onNonEmpty: (resets) => Option.some(Array.max(resets, Order.number)),
    }),
  );

const usageLimitScope = (failure: ProviderFailure) => {
  const modelWindows = rejectedModelWindows(failure);
  const accountRejected = Array.some(ACCOUNT_WINDOWS, (window) => windowRejected(failure, window));

  if (Array.isEmptyReadonlyArray(modelWindows) || accountRejected) {
    return { scope: "account" as const, resetsAt: resetsAt(failure) };
  }

  return {
    scope: "model" as const,
    resetsAt: Option.orElse(latestReset(failure, modelWindows), () => resetsAt(failure)),
  };
};

const rejectedByUnifiedLimit = (failure: ProviderFailure) => {
  const overage = header(failure, "anthropic-ratelimit-unified-overage-status");

  return (
    Option.contains(header(failure, "anthropic-ratelimit-unified-status"), "rejected") &&
    (Option.isNone(overage) || Option.contains(overage, "rejected"))
  );
};

export const classifyAnthropicFailure = (failure: ProviderFailure, now: number) => {
  const { status, body } = failure;
  const type = errorType(failure);
  const originalError = Option.some<unknown>(projectProviderFailure(failure));
  const provider = ModelProvider.AnthropicClaudeCode;
  const isType = (candidate: (typeof ERROR_TYPES)[number]) => Option.contains(type, candidate);

  if (hasStatus(failure, 529) || isType("overloaded_error")) {
    return new AIProviderOverloadedCause({
      provider,
      status,
      retryAfterMillis: retryAfterMillis(failure),
      originalError,
      message: "Anthropic reported the model as overloaded",
    });
  }

  if (hasStatus(failure, 401) || hasStatus(failure, 403) || isType("authentication_error")) {
    return new AIProviderCredentialsRejectedCause({
      provider,
      status,
      revoked: body.includes(REVOKED_MARKER),
      originalError,
      message: "Anthropic rejected the stored OAuth credentials",
    });
  }

  const mentionsCredits = CREDIT_MARKERS.some((marker) =>
    body.toLowerCase().includes(marker.toLowerCase()),
  );

  if (isType("billing_error") || mentionsCredits) {
    return new AIProviderBillingCause({
      provider,
      status,
      originalError,
      message: "Anthropic requires extra usage credits for this account",
    });
  }

  if (hasStatus(failure, 429) || isType("rate_limit_error")) {
    const window = claimWindow(failure);
    const reset = resetsAt(failure);

    if (rejectedByUnifiedLimit(failure)) {
      const { scope, resetsAt: limitResetsAt } = usageLimitScope(failure);

      return new AIProviderUsageLimitReachedCause({
        provider,
        window,
        scope,
        planType: Option.none(),
        resetsAt: limitResetsAt,
        promoMessage: Option.none(),
        accountsExhausted: exhaustedAccounts(failure),
        originalError,
        message: "Anthropic reported the plan usage limit as reached",
      });
    }

    return new AIProviderRateLimitedCause({
      provider,
      status,
      window,
      resetsAt: reset,
      retryAfterMillis: Option.orElse(retryAfterMillis(failure), () =>
        Option.flatMap(reset, (seconds) => millisUntil(seconds, now)),
      ),
      originalError,
      message: "Anthropic is rate limiting this account",
    });
  }

  if (
    hasStatus(failure, 408) ||
    hasStatus(failure, 409) ||
    statusAtLeast(failure, 500) ||
    isType("timeout_error") ||
    isType("api_error")
  ) {
    return new AIProviderUnavailableCause({
      provider,
      status,
      originalError,
      message: "Anthropic could not serve the request",
    });
  }

  const providerMessage = providerFailureText(failure);

  return new AIProviderRequestRejectedCause({
    provider,
    status,
    providerErrorType: type,
    providerMessage,
    originalError,
    message: Option.match(providerMessage, {
      onNone: () => "Anthropic rejected the request",
      onSome: (text) => `Anthropic rejected the request: ${text}`,
    }),
  });
};
