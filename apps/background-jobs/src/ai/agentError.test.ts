import { ModelProvider } from "@reintersect/database";
import {
  AIProviderBillingCause,
  AIProviderCredentialsRejectedCause,
  AIProviderOverloadedCause,
  AIProviderRateLimitedCause,
  AIProviderRequestRejectedCause,
  AIProviderUnavailableCause,
  AIProviderUsageLimitReachedCause,
} from "@reintersect/effect/errors";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { declinedAgentError, internalAgentError, toAgentErrorData } from "./agentError";

const RESETS_AT = 1_700_003_600;

const overloaded = new AIProviderOverloadedCause({
  provider: ModelProvider.AnthropicClaudeCode,
  status: Option.some(529),
  retryAfterMillis: Option.none(),
  originalError: Option.none(),
  message: "overloaded",
});

const usageLimit = new AIProviderUsageLimitReachedCause({
  provider: ModelProvider.AnthropicClaudeCode,
  window: "five-hour",
  planType: Option.none(),
  resetsAt: Option.some(RESETS_AT),
  promoMessage: Option.none(),
  originalError: Option.none(),
  message: "usage limit",
});

describe("toAgentErrorData", () => {
  it("blames Anthropic by name when Anthropic is overloaded", () => {
    const data = toAgentErrorData({ cause: overloaded, phase: "retrying" });

    expect(data).toMatchObject({
      kind: "provider-overloaded",
      phase: "retrying",
      provider: ModelProvider.AnthropicClaudeCode,
      title: "Anthropic is overloaded",
      retryable: true,
    });
    expect(data.detail).toContain("Nothing is wrong with your account");
  });

  it("blames OpenAI by name for the same failure on the other provider", () => {
    const data = toAgentErrorData({
      cause: new AIProviderUnavailableCause({
        provider: ModelProvider.OpenAICodex,
        status: Option.some(500),
        originalError: Option.none(),
        message: "unavailable",
      }),
      phase: "failed",
    });

    expect(data.title).toBe("OpenAI couldn't complete the request");
    expect(data.provider).toBe(ModelProvider.OpenAICodex);
  });

  it("carries the reset time through so the UI can count down to it", () => {
    const data = toAgentErrorData({ cause: usageLimit, phase: "failed" });

    expect(data).toMatchObject({
      kind: "provider-usage-limit",
      resetsAt: RESETS_AT,
      retryable: false,
    });
  });

  it("says whose limit was hit, so it does not read as a Reintersect limit", () => {
    const data = toAgentErrorData({ cause: usageLimit, phase: "failed" });

    expect(data.detail).toContain("your Anthropic plan's five-hour allowance");
    expect(data.detail).toContain("not on Reintersect");
  });

  it("prefers the provider's own promo copy when it sent one", () => {
    const data = toAgentErrorData({
      cause: new AIProviderUsageLimitReachedCause({
        provider: ModelProvider.OpenAICodex,
        window: "unknown",
        planType: Option.some("plus"),
        resetsAt: Option.none(),
        promoMessage: Option.some("Upgrade to Pro for more Codex usage."),
        originalError: Option.none(),
        message: "usage limit",
      }),
      phase: "failed",
    });

    expect(data.detail).toBe("Upgrade to Pro for more Codex usage.");
  });

  it("names the weekly windows the vendors actually report", () => {
    const detailFor = (window: "seven-day" | "seven-day-opus" | "seven-day-sonnet") =>
      toAgentErrorData({
        cause: new AIProviderUsageLimitReachedCause({
          provider: ModelProvider.AnthropicClaudeCode,
          window,
          planType: Option.none(),
          resetsAt: Option.none(),
          promoMessage: Option.none(),
          originalError: Option.none(),
          message: "usage limit",
        }),
        phase: "failed",
      }).detail;

    expect(detailFor("seven-day")).toContain("weekly allowance");
    expect(detailFor("seven-day-opus")).toContain("weekly Opus allowance");
    expect(detailFor("seven-day-sonnet")).toContain("weekly Sonnet allowance");
  });

  it("points a revoked token at settings rather than offering a retry", () => {
    const data = toAgentErrorData({
      cause: new AIProviderCredentialsRejectedCause({
        provider: ModelProvider.AnthropicClaudeCode,
        status: Option.some(403),
        revoked: true,
        originalError: Option.none(),
        message: "revoked",
      }),
      phase: "failed",
    });

    expect(data).toMatchObject({ kind: "provider-credentials", retryable: false });
    expect(data.detail).toContain("revoked the token");
    expect(data.detail).toContain("Settings");
  });

  it("keeps billing separate from a usage limit", () => {
    const data = toAgentErrorData({
      cause: new AIProviderBillingCause({
        provider: ModelProvider.OpenAICodex,
        status: Option.some(402),
        originalError: Option.none(),
        message: "billing",
      }),
      phase: "failed",
    });

    expect(data).toMatchObject({ kind: "provider-billing", retryable: false });
  });

  it("surfaces the provider's own error type on a rejected request", () => {
    const data = toAgentErrorData({
      cause: new AIProviderRequestRejectedCause({
        provider: ModelProvider.AnthropicClaudeCode,
        status: Option.some(413),
        providerErrorType: Option.some("request_too_large"),
        originalError: Option.none(),
        message: "rejected",
      }),
      phase: "failed",
    });

    expect(data.detail).toContain("request_too_large");
  });

  it("records the attempt so a retry reads as progress rather than a repeat failure", () => {
    const data = toAgentErrorData({
      cause: overloaded,
      phase: "retrying",
      attempt: 2,
      maxAttempts: 4,
      nextAttemptAt: 1_700_000_005_000,
    });

    expect(data).toMatchObject({
      phase: "retrying",
      attempt: 2,
      maxAttempts: 4,
      nextAttemptAt: 1_700_000_005_000,
    });
  });

  it("omits attempt bookkeeping entirely when there is none", () => {
    const data = toAgentErrorData({ cause: overloaded, phase: "recovered" });

    expect(Object.keys(data)).not.toContain("attempt");
    expect(Object.keys(data)).not.toContain("nextAttemptAt");
  });

  it("keeps a rate limit distinct from a reached usage limit", () => {
    const data = toAgentErrorData({
      cause: new AIProviderRateLimitedCause({
        provider: ModelProvider.AnthropicClaudeCode,
        status: Option.some(429),
        window: "unknown",
        resetsAt: Option.none(),
        retryAfterMillis: Option.some(5000),
        originalError: Option.none(),
        message: "rate limited",
      }),
      phase: "retrying",
    });

    expect(data).toMatchObject({ kind: "provider-rate-limit", retryable: true });
  });
});

describe("declinedAgentError", () => {
  it("names Claude when Anthropic's safety checks stop the reply", () => {
    const data = declinedAgentError(ModelProvider.AnthropicClaudeCode);

    expect(data).toMatchObject({
      kind: "provider-declined",
      phase: "failed",
      provider: ModelProvider.AnthropicClaudeCode,
      title: "Claude declined this request",
      retryable: false,
    });
    expect(data.detail).toContain("Try a different model or rephrase.");
  });

  it("names Codex when the request runs on the other provider", () => {
    const data = declinedAgentError(ModelProvider.OpenAICodex);

    expect(data).toMatchObject({
      kind: "provider-declined",
      phase: "failed",
      provider: ModelProvider.OpenAICodex,
      title: "Codex declined this request",
      retryable: false,
    });
    expect(data.detail).toContain("Try a different model or rephrase.");
  });
});

describe("internalAgentError", () => {
  it("takes the blame instead of pointing at a provider", () => {
    const data = internalAgentError("the stream ended early");

    expect(data).toMatchObject({
      kind: "internal",
      phase: "failed",
      provider: null,
      title: "Reintersect couldn't finish this response",
      detail: "the stream ended early",
      retryable: true,
    });
  });
});
