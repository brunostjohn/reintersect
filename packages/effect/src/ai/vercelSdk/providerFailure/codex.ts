import type { AIProviderLimitWindow } from "#errors/index";
import type { ProviderFailure } from "./types";
import { ModelProvider } from "@reintersect/database";
import { Option } from "effect";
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
  hasStatus,
  header,
  millisUntil,
  numericHeader,
  projectProviderFailure,
  retryAfterMillis,
  statusAtLeast,
} from "./types";

const FIVE_HOUR_WINDOW_MINUTES = 300;
const SEVEN_DAY_WINDOW_MINUTES = 10_080;

const CREDITS_DEPLETED = "credits_depleted";
const USAGE_LIMIT_REACHED = "usage_limit_reached";
const RATE_LIMIT_REACHED = "rate_limit_reached";
const USAGE_NOT_INCLUDED = "usage_not_included";
const QUOTA_EXCEEDED = "quota_exceeded";

const reachedType = (failure: ProviderFailure) =>
  header(failure, "x-codex-rate-limit-reached-type").pipe(
    Option.orElse(() =>
      failure.body.includes(USAGE_LIMIT_REACHED) ? Option.some(USAGE_LIMIT_REACHED) : Option.none(),
    ),
  );

const windowOf = (failure: ProviderFailure): AIProviderLimitWindow => {
  const minutes = numericHeader(failure, "x-codex-primary-window-minutes");

  if (Option.contains(minutes, FIVE_HOUR_WINDOW_MINUTES)) return "five-hour";
  if (Option.contains(minutes, SEVEN_DAY_WINDOW_MINUTES)) return "seven-day";

  return "unknown";
};

const resetsAt = (failure: ProviderFailure) =>
  numericHeader(failure, "x-codex-primary-reset-at").pipe(
    Option.orElse(() => numericHeader(failure, "x-codex-secondary-reset-at")),
  );

export const classifyCodexFailure = (failure: ProviderFailure, now: number) => {
  const { status, body } = failure;
  const originalError = Option.some<unknown>(projectProviderFailure(failure));
  const provider = ModelProvider.OpenAICodex;
  const reached = reachedType(failure);
  const mentions = (marker: string) =>
    Option.exists(reached, (value) => value.includes(marker)) || body.includes(marker);

  if (hasStatus(failure, 529) || hasStatus(failure, 503)) {
    return new AIProviderOverloadedCause({
      provider,
      status,
      retryAfterMillis: retryAfterMillis(failure),
      originalError,
      message: "OpenAI reported the model as at capacity",
    });
  }

  if (hasStatus(failure, 401) || hasStatus(failure, 403)) {
    return new AIProviderCredentialsRejectedCause({
      provider,
      status,
      revoked: body.includes("invalid_grant"),
      originalError,
      message: "OpenAI rejected the stored ChatGPT credentials",
    });
  }

  if (mentions(CREDITS_DEPLETED) || mentions(QUOTA_EXCEEDED) || mentions(USAGE_NOT_INCLUDED)) {
    return new AIProviderBillingCause({
      provider,
      status,
      originalError,
      message: "This ChatGPT plan does not cover the request",
    });
  }

  if (mentions(USAGE_LIMIT_REACHED)) {
    return new AIProviderUsageLimitReachedCause({
      provider,
      window: windowOf(failure),
      planType: header(failure, "x-codex-plan-type"),
      resetsAt: resetsAt(failure),
      promoMessage: header(failure, "x-codex-promo-message"),
      originalError,
      message: "OpenAI reported the plan usage limit as reached",
    });
  }

  if (hasStatus(failure, 429) || mentions(RATE_LIMIT_REACHED)) {
    const reset = resetsAt(failure);

    return new AIProviderRateLimitedCause({
      provider,
      status,
      window: windowOf(failure),
      resetsAt: reset,
      retryAfterMillis: Option.orElse(retryAfterMillis(failure), () =>
        Option.flatMap(reset, (seconds) => millisUntil(seconds, now)),
      ),
      originalError,
      message: "OpenAI is rate limiting this account",
    });
  }

  if (hasStatus(failure, 408) || hasStatus(failure, 409) || statusAtLeast(failure, 500)) {
    return new AIProviderUnavailableCause({
      provider,
      status,
      originalError,
      message: "OpenAI could not serve the request",
    });
  }

  return new AIProviderRequestRejectedCause({
    provider,
    status,
    providerErrorType: reached,
    originalError,
    message: "OpenAI rejected the request",
  });
};
