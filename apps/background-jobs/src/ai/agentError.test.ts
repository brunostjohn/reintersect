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
import { declinedAgentError, toAgentErrorData } from "./agentError";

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
  scope: "account",
  planType: Option.none(),
  resetsAt: Option.some(RESETS_AT),
  promoMessage: Option.none(),
  accountsExhausted: Option.none(),
  originalError: Option.none(),
  message: "usage limit",
});

const modelLimit = (resetsAt: Option.Option<number>, accountsExhausted: Option.Option<number>) =>
  new AIProviderUsageLimitReachedCause({
    provider: ModelProvider.AnthropicClaudeCode,
    window: "seven-day",
    scope: "model",
    planType: Option.none(),
    resetsAt,
    promoMessage: Option.none(),
    accountsExhausted,
    originalError: Option.none(),
    message: "model usage limit",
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

  it("keeps the single-account title when only one account hit its limit", () => {
    const data = toAgentErrorData({ cause: usageLimit, phase: "failed" });

    expect(data.title).toBe("Anthropic usage limit reached");
    expect(data.detail).toBe(
      "You've used up your Anthropic plan's five-hour allowance. This is a limit on your Anthropic plan, not on Reintersect.",
    );
  });

  it("says every account is out when the whole pool hit its limits", () => {
    const data = toAgentErrorData({
      cause: new AIProviderUsageLimitReachedCause({
        provider: ModelProvider.OpenAICodex,
        window: "five-hour",
        scope: "account",
        planType: Option.some("plus"),
        resetsAt: Option.some(RESETS_AT),
        promoMessage: Option.some("Upgrade to Pro for more Codex usage."),
        accountsExhausted: Option.some(3),
        originalError: Option.none(),
        message: "usage limit",
      }),
      phase: "failed",
    });

    expect(data).toMatchObject({
      kind: "provider-usage-limit",
      title: "All 3 OpenAI accounts reached their limits",
      detail:
        "Every OpenAI account you connected is at its plan limit. Add another account or wait for a reset.",
      resetsAt: RESETS_AT,
      retryable: false,
    });
  });

  it("says a model-scoped limit leaves the account's other models working", () => {
    const data = toAgentErrorData({
      cause: modelLimit(Option.some(RESETS_AT), Option.none()),
      phase: "failed",
    });

    expect(data).toMatchObject({
      kind: "provider-usage-limit",
      title: "Anthropic limit reached for this model",
      detail:
        "This account has used its weekly allowance for this model. Other models still work on it. Switch models or wait for the reset.",
      resetsAt: RESETS_AT,
      retryable: false,
    });
  });

  it("says every account is out on this model when the pool hit the model's limit", () => {
    const data = toAgentErrorData({
      cause: modelLimit(Option.none(), Option.some(2)),
      phase: "failed",
    });

    expect(data).toMatchObject({
      kind: "provider-usage-limit",
      title: "All 2 Anthropic accounts reached their limit for this model",
      detail:
        "Every Anthropic account you connected has used its weekly allowance for this model. Other models still work on them. Switch models or wait for the reset.",
      retryable: false,
    });
    expect(Object.keys(data)).not.toContain("resetsAt");
  });

  it("prefers the provider's own promo copy when it sent one", () => {
    const data = toAgentErrorData({
      cause: new AIProviderUsageLimitReachedCause({
        provider: ModelProvider.OpenAICodex,
        window: "unknown",
        scope: "account",
        planType: Option.some("plus"),
        resetsAt: Option.none(),
        promoMessage: Option.some("Upgrade to Pro for more Codex usage."),
        accountsExhausted: Option.none(),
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
          scope: "account",
          planType: Option.none(),
          resetsAt: Option.none(),
          promoMessage: Option.none(),
          accountsExhausted: Option.none(),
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
        providerMessage: Option.none(),
        originalError: Option.none(),
        message: "rejected",
      }),
      phase: "failed",
    });

    expect(data.detail).toBe("Anthropic refused this request (request_too_large).");
  });

  it("shows what the provider said when it rejected the request", () => {
    const data = toAgentErrorData({
      cause: new AIProviderRequestRejectedCause({
        provider: ModelProvider.OpenAICodex,
        status: Option.some(400),
        providerErrorType: Option.some("invalid_request"),
        providerMessage: Option.some("The model gpt-9 does not exist."),
        originalError: Option.none(),
        message: "rejected",
      }),
      phase: "failed",
    });

    expect(data).toMatchObject({
      kind: "provider-rejected",
      title: "OpenAI rejected the request",
      detail: "OpenAI said: The model gpt-9 does not exist.",
    });
  });

  it("says when a limit resets if the provider never said", () => {
    const data = toAgentErrorData({
      cause: new AIProviderUsageLimitReachedCause({
        provider: ModelProvider.OpenAICodex,
        window: "unknown",
        scope: "account",
        planType: Option.none(),
        resetsAt: Option.none(),
        promoMessage: Option.none(),
        accountsExhausted: Option.none(),
        originalError: Option.none(),
        message: "usage limit",
      }),
      phase: "failed",
    });

    expect(data.detail).toBe(
      "You've used up your OpenAI plan's allowance. It resets when OpenAI's window rolls over. This is a limit on your OpenAI plan, not on Reintersect.",
    );
  });

  it("carries the failed stream so the member can ask to resume it later", () => {
    const data = toAgentErrorData({ cause: usageLimit, phase: "failed", failedStreamId: "s-1" });

    expect(data).toMatchObject({ failedStreamId: "s-1", resetsAt: RESETS_AT });
    expect(Object.keys(toAgentErrorData({ cause: usageLimit, phase: "failed" }))).not.toContain(
      "failedStreamId",
    );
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
