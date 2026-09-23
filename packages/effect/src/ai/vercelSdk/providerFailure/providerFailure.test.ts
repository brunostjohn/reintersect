import { ModelProvider } from "@reintersect/database";
import { APICallError } from "ai";
import { Duration, Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  classifyProviderFailure,
  isRetryableProviderFailure,
  providerFailureRetryDelay,
} from "./index";

const NOW = 1_700_000_000_000;
const NOW_SECONDS = NOW / 1000;

interface FailureFixture {
  readonly status?: number;
  readonly headers?: Record<string, string>;
  readonly body?: string;
  readonly message?: string;
}

const apiCallError = ({ status, headers, body, message }: FailureFixture) =>
  new APICallError({
    message: message ?? "call failed",
    url: "https://api.example.com/v1/messages",
    requestBodyValues: {},
    statusCode: status,
    responseHeaders: headers,
    responseBody: body,
  });

const classify = (provider: ModelProvider, fixture: FailureFixture) =>
  Option.getOrThrow(classifyProviderFailure({ error: apiCallError(fixture), provider, now: NOW }));

const anthropic = (fixture: FailureFixture) => classify(ModelProvider.AnthropicClaudeCode, fixture);

const codex = (fixture: FailureFixture) => classify(ModelProvider.OpenAICodex, fixture);

describe("classifyProviderFailure", () => {
  it("ignores anything that is not a provider call failure", () => {
    expect(
      classifyProviderFailure({
        error: new Error("socket hang up"),
        provider: ModelProvider.AnthropicClaudeCode,
        now: NOW,
      }),
    ).toStrictEqual(Option.none());
  });
});

describe("Anthropic failures", () => {
  it("treats a 529 as overloaded", () => {
    expect(anthropic({ status: 529 })._tag).toBe("AIProviderOverloadedCause");
  });

  it("treats an overloaded_error body as overloaded even without the status", () => {
    const cause = anthropic({ body: '{"type":"error","error":{"type":"overloaded_error"}}' });

    expect(cause._tag).toBe("AIProviderOverloadedCause");
  });

  it("reads overloaded_error through the whitespace the SDK sometimes leaves in", () => {
    const cause = anthropic({ body: '{"type": "error", "error": {"type": "overloaded_error"}}' });

    expect(cause._tag).toBe("AIProviderOverloadedCause");
  });

  it("flags a revoked OAuth token so the member is told to reconnect", () => {
    const cause = anthropic({ status: 403, message: "OAuth token has been revoked" });

    expect(cause).toMatchObject({ _tag: "AIProviderCredentialsRejectedCause", revoked: true });
  });

  it("separates a plain 401 from a revocation", () => {
    expect(anthropic({ status: 401 })).toMatchObject({
      _tag: "AIProviderCredentialsRejectedCause",
      revoked: false,
    });
  });

  it("routes a billing_error to billing rather than a generic rejection", () => {
    const cause = anthropic({
      status: 400,
      body: '{"type":"error","error":{"type":"billing_error"}}',
    });

    expect(cause._tag).toBe("AIProviderBillingCause");
  });

  it("routes a credits_required 429 to billing, not to the rate limit", () => {
    const cause = anthropic({
      status: 429,
      body: '{"error":{"details":{"error_code":"credits_required"}}}',
    });

    expect(cause._tag).toBe("AIProviderBillingCause");
  });

  it("reads a rejected unified limit as a reached usage limit with its reset", () => {
    const cause = anthropic({
      status: 429,
      headers: {
        "anthropic-ratelimit-unified-status": "rejected",
        "anthropic-ratelimit-unified-reset": String(NOW_SECONDS + 3600),
        "anthropic-ratelimit-unified-representative-claim": "five_hour",
      },
    });

    expect(cause).toMatchObject({
      _tag: "AIProviderUsageLimitReachedCause",
      window: "five-hour",
      resetsAt: Option.some(NOW_SECONDS + 3600),
    });
  });

  it("keeps a rejected limit that overage can still absorb as a plain rate limit", () => {
    const cause = anthropic({
      status: 429,
      headers: {
        "anthropic-ratelimit-unified-status": "rejected",
        "anthropic-ratelimit-unified-overage-status": "allowed",
        "anthropic-ratelimit-unified-reset": String(NOW_SECONDS + 60),
      },
    });

    expect(cause._tag).toBe("AIProviderRateLimitedCause");
  });

  it("maps each representative claim onto a known window", () => {
    const windowFor = (claim: string) =>
      anthropic({
        status: 429,
        headers: {
          "anthropic-ratelimit-unified-status": "rejected",
          "anthropic-ratelimit-unified-representative-claim": claim,
        },
      });

    expect(windowFor("seven_day")).toMatchObject({ window: "seven-day" });
    expect(windowFor("seven_day_opus")).toMatchObject({ window: "seven-day-opus" });
    expect(windowFor("seven_day_sonnet")).toMatchObject({ window: "seven-day-sonnet" });
    expect(windowFor("seven_day_overage_included")).toMatchObject({ window: "seven-day" });
    expect(windowFor("overage")).toMatchObject({ window: "overage" });
    expect(windowFor("something_new")).toMatchObject({ window: "unknown" });
  });

  it("prefers an explicit retry-after over the derived reset", () => {
    const cause = anthropic({
      status: 429,
      headers: {
        "retry-after": "12",
        "anthropic-ratelimit-unified-reset": String(NOW_SECONDS + 3600),
      },
    });

    expect(cause).toMatchObject({ retryAfterMillis: Option.some(12_000) });
  });

  it("caps a derived retry-after at six hours", () => {
    const cause = anthropic({
      status: 429,
      headers: { "anthropic-ratelimit-unified-reset": String(NOW_SECONDS + 86_400) },
    });

    expect(cause).toMatchObject({ retryAfterMillis: Option.some(21_600_000) });
  });

  it("drops a reset that has already passed rather than scheduling a zero wait", () => {
    const cause = anthropic({
      status: 429,
      headers: { "anthropic-ratelimit-unified-reset": String(NOW_SECONDS - 10) },
    });

    expect(cause).toMatchObject({ retryAfterMillis: Option.none() });
  });

  it("treats 5xx and timeouts as the provider being unavailable", () => {
    expect(anthropic({ status: 500 })._tag).toBe("AIProviderUnavailableCause");
    expect(anthropic({ status: 408 })._tag).toBe("AIProviderUnavailableCause");
  });

  it("keeps an oversized request a rejection rather than an outage", () => {
    const cause = anthropic({
      status: 413,
      body: '{"type":"error","error":{"type":"request_too_large"}}',
    });

    expect(cause).toMatchObject({
      _tag: "AIProviderRequestRejectedCause",
      providerErrorType: Option.some("request_too_large"),
    });
  });
});

describe("Codex failures", () => {
  it("treats a 503 as the model being at capacity", () => {
    expect(codex({ status: 503 })._tag).toBe("AIProviderOverloadedCause");
  });

  it("reads each workspace usage-limit reached type as a usage limit", () => {
    const cause = codex({
      status: 429,
      headers: {
        "x-codex-rate-limit-reached-type": "workspace_member_usage_limit_reached",
        "x-codex-primary-reset-at": String(NOW_SECONDS + 900),
        "x-codex-primary-window-minutes": "300",
        "x-codex-promo-message": "Upgrade for more",
      },
    });

    expect(cause).toMatchObject({
      _tag: "AIProviderUsageLimitReachedCause",
      window: "five-hour",
      resetsAt: Option.some(NOW_SECONDS + 900),
      promoMessage: Option.some("Upgrade for more"),
    });
  });

  it("reads depleted credits as billing rather than a usage limit", () => {
    const cause = codex({
      status: 429,
      headers: { "x-codex-rate-limit-reached-type": "workspace_owner_credits_depleted" },
    });

    expect(cause._tag).toBe("AIProviderBillingCause");
  });

  it("reads a plain rate_limit_reached as a rate limit", () => {
    const cause = codex({
      status: 429,
      headers: {
        "x-codex-rate-limit-reached-type": "rate_limit_reached",
        "x-codex-primary-window-minutes": "10080",
      },
    });

    expect(cause).toMatchObject({ _tag: "AIProviderRateLimitedCause", window: "seven-day" });
  });

  it("treats a plan that does not include Codex as billing", () => {
    expect(codex({ status: 403, body: "usage_not_included" })).toMatchObject({
      _tag: "AIProviderCredentialsRejectedCause",
    });
    expect(codex({ status: 402, body: "usage_not_included" })._tag).toBe("AIProviderBillingCause");
  });

  it("reads the newer quota and spend-limit codes as billing", () => {
    const codes = [
      "insufficient_quota",
      "credit_balance_exhausted",
      "organization_spend_limit_exceeded",
      "project_spend_limit_exceeded",
      "organization_usage_limit_exceeded",
    ];

    for (const code of codes) {
      const cause = codex({ status: 429, body: JSON.stringify({ error: { type: code, code } }) });

      expect(cause._tag).toBe("AIProviderBillingCause");
    }
  });

  it("treats a slow_down 503 as a rate limit rather than capacity", () => {
    const cause = codex({ status: 503, body: JSON.stringify({ error: { code: "slow_down" } }) });

    expect(cause._tag).toBe("AIProviderRateLimitedCause");
  });

  it("keeps a policy refusal a rejection even when it arrives as a 403", () => {
    const cause = codex({
      status: 403,
      body: JSON.stringify({ error: { code: "misalignment_policy_violation" } }),
    });

    expect(cause).toMatchObject({
      _tag: "AIProviderRequestRejectedCause",
      providerErrorType: Option.some("misalignment_policy_violation"),
    });
  });

  it("falls back to the secondary reset when there is no primary one", () => {
    const cause = codex({
      status: 429,
      headers: { "x-codex-secondary-reset-at": String(NOW_SECONDS + 30) },
    });

    expect(cause).toMatchObject({ resetsAt: Option.some(NOW_SECONDS + 30) });
  });
});

describe("retry policy", () => {
  it("retries an overloaded provider", () => {
    expect(isRetryableProviderFailure(anthropic({ status: 529 }))).toBe(true);
  });

  it("retries an unavailable provider", () => {
    expect(isRetryableProviderFailure(anthropic({ status: 500 }))).toBe(true);
  });

  it("never retries a reached usage limit", () => {
    const cause = anthropic({
      status: 429,
      headers: {
        "anthropic-ratelimit-unified-status": "rejected",
        "anthropic-ratelimit-unified-reset": String(NOW_SECONDS + 3600),
      },
    });

    expect(isRetryableProviderFailure(cause)).toBe(false);
  });

  it("never retries rejected credentials or billing", () => {
    expect(isRetryableProviderFailure(anthropic({ status: 401 }))).toBe(false);
    expect(
      isRetryableProviderFailure(
        anthropic({ status: 400, body: '{"type":"error","error":{"type":"billing_error"}}' }),
      ),
    ).toBe(false);
  });

  it("retries a short rate limit but waits out a long one", () => {
    const shortWait = anthropic({ status: 429, headers: { "retry-after": "5" } });
    const longWait = anthropic({ status: 429, headers: { "retry-after": "600" } });

    expect(isRetryableProviderFailure(shortWait)).toBe(true);
    expect(isRetryableProviderFailure(longWait)).toBe(false);
  });

  it("hands back the provider's own wait when it gave one", () => {
    const cause = anthropic({ status: 429, headers: { "retry-after": "5" } });

    expect(providerFailureRetryDelay(cause)).toStrictEqual(Option.some(Duration.seconds(5)));
  });

  it("has no delay to offer for a failure the provider did not time", () => {
    expect(providerFailureRetryDelay(anthropic({ status: 500 }))).toStrictEqual(Option.none());
  });
});
