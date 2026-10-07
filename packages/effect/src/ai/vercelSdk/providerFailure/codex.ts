import type { AIProviderLimitWindow } from "#errors/index";
import type { ProviderFailure } from "./types";
import { ModelProvider } from "@reintersect/database";
import { Array, Option, Order, pipe, Schema } from "effect";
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

const FIVE_HOUR_WINDOW_MINUTES = 300;
const SEVEN_DAY_WINDOW_MINUTES = 10_080;
const FULL_PERCENT = 100;
const CODEX_SLOTS = ["primary", "secondary"] as const;

type CodexSlot = (typeof CODEX_SLOTS)[number];

const USAGE_LIMIT_REACHED = "usage_limit_reached";
const RATE_LIMIT_REACHED = "rate_limit_reached";
const SLOW_DOWN = "slow_down";
const BILLING_MARKERS = [
  "credits_depleted",
  "quota_exceeded",
  "usage_not_included",
  "insufficient_quota",
  "credit_balance_exhausted",
  "organization_spend_limit_exceeded",
  "project_spend_limit_exceeded",
  "organization_usage_limit_exceeded",
];
const POLICY_MARKERS = ["bio_policy", "cyber_policy", "misalignment_policy_violation"];

const reachedType = (failure: ProviderFailure) =>
  header(failure, "x-codex-rate-limit-reached-type").pipe(
    Option.orElse(() =>
      failure.body.includes(USAGE_LIMIT_REACHED) ? Option.some(USAGE_LIMIT_REACHED) : Option.none(),
    ),
  );

const CodexErrorBody = Schema.parseJson(
  Schema.Struct({ error: Schema.Struct({ resets_at: Schema.Number }) }),
);

const slotWindow = (failure: ProviderFailure, slot: CodexSlot) => ({
  minutes: numericHeader(failure, `x-codex-${slot}-window-minutes`),
  usedPercent: numericHeader(failure, `x-codex-${slot}-used-percent`),
  resetsAt: numericHeader(failure, `x-codex-${slot}-reset-at`),
});

type SlotWindow = ReturnType<typeof slotWindow>;

const byReset = Order.mapInput(
  Option.getOrder(Order.number),
  (window: SlotWindow) => window.resetsAt,
);

const exhaustedWindow = (failure: ProviderFailure) =>
  pipe(
    CODEX_SLOTS,
    Array.map((slot) => slotWindow(failure, slot)),
    Array.filter(({ usedPercent }) => Option.exists(usedPercent, (used) => used >= FULL_PERCENT)),
    Array.match({
      onEmpty: () => Option.none<SlotWindow>(),
      onNonEmpty: (windows) => Option.some(Array.max(windows, byReset)),
    }),
  );

const windowOf = (failure: ProviderFailure): AIProviderLimitWindow => {
  const minutes = exhaustedWindow(failure).pipe(
    Option.flatMap((window) => window.minutes),
    Option.orElse(() => numericHeader(failure, "x-codex-primary-window-minutes")),
  );

  if (Option.contains(minutes, FIVE_HOUR_WINDOW_MINUTES)) return "five-hour";
  if (Option.contains(minutes, SEVEN_DAY_WINDOW_MINUTES)) return "seven-day";

  return "unknown";
};

const resetsAt = (failure: ProviderFailure) =>
  Schema.decodeUnknownOption(CodexErrorBody)(failure.error.responseBody ?? "").pipe(
    Option.map(({ error }) => error.resets_at),
    Option.orElse(() => Option.flatMap(exhaustedWindow(failure), (window) => window.resetsAt)),
    Option.orElse(() => numericHeader(failure, "x-codex-primary-reset-at")),
    Option.orElse(() => numericHeader(failure, "x-codex-secondary-reset-at")),
  );

export const classifyCodexFailure = (failure: ProviderFailure, now: number) => {
  const { status, body } = failure;
  const originalError = Option.some<unknown>(projectProviderFailure(failure));
  const provider = ModelProvider.OpenAICodex;
  const reached = reachedType(failure);
  const mentions = (marker: string) =>
    Option.exists(reached, (value) => value.includes(marker)) || body.includes(marker);

  const policy = Array.findFirst(POLICY_MARKERS, mentions);

  if (Option.isSome(policy)) {
    return new AIProviderRequestRejectedCause({
      provider,
      status,
      providerErrorType: policy,
      providerMessage: providerFailureText(failure),
      originalError,
      message: "OpenAI declined the request under its content policy",
    });
  }

  if ((hasStatus(failure, 529) || hasStatus(failure, 503)) && !mentions(SLOW_DOWN)) {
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

  if (Array.some(BILLING_MARKERS, mentions)) {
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
      scope: "account",
      planType: header(failure, "x-codex-plan-type"),
      resetsAt: resetsAt(failure),
      promoMessage: header(failure, "x-codex-promo-message"),
      accountsExhausted: exhaustedAccounts(failure),
      originalError,
      message: "OpenAI reported the plan usage limit as reached",
    });
  }

  if (hasStatus(failure, 429) || mentions(RATE_LIMIT_REACHED) || mentions(SLOW_DOWN)) {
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
    providerMessage: providerFailureText(failure),
    originalError,
    message: "OpenAI rejected the request",
  });
};
