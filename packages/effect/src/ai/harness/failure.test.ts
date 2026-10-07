import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import { Option } from "effect";
import { classifyHarnessFailure } from "#ai/harness/failure";

const CLAUDE = ModelProvider.AnthropicClaudeCode;
const CODEX = ModelProvider.OpenAICodex;

const CASES = [
  [CLAUDE, "HTTP 401: authentication_failed", "AIProviderCredentialsRejectedCause", 401],
  [CLAUDE, "HTTP 403: oauth_org_not_allowed", "AIProviderCredentialsRejectedCause", 403],
  [CLAUDE, "Invalid API key · Please run /login", "AIProviderCredentialsRejectedCause", undefined],
  [
    CLAUDE,
    "OAuth token has expired. Please obtain a new token.",
    "AIProviderCredentialsRejectedCause",
    undefined,
  ],
  [CLAUDE, "rate_limit", "AIProviderRateLimitedCause", undefined],
  [CLAUDE, "Claude Code reported an API error (HTTP 429)", "AIProviderRateLimitedCause", 429],
  [
    CLAUDE,
    "Claude AI usage limit reached|1760000000",
    "AIProviderUsageLimitReachedCause",
    undefined,
  ],
  [CLAUDE, "5-hour limit reached ∙ resets 3pm", "AIProviderUsageLimitReachedCause", undefined],
  [CLAUDE, 'API Error: 529 {"type":"overloaded_error"}', "AIProviderOverloadedCause", 529],
  [CLAUDE, 'API Error: 500 {"type":"api_error"}', "AIProviderUnavailableCause", 500],
  [CLAUDE, "Credit balance is too low", "AIProviderBillingCause", undefined],
  [CLAUDE, "HTTP 404: model_not_found", "AIProviderRequestRejectedCause", 404],
  [
    CODEX,
    "unexpected status 401 Unauthorized: token expired",
    "AIProviderCredentialsRejectedCause",
    401,
  ],
  [
    CODEX,
    "exceeded retry limit, last status: 429 Too Many Requests",
    "AIProviderRateLimitedCause",
    429,
  ],
  [
    CODEX,
    "exceeded retry limit, last status: 503 Service Unavailable",
    "AIProviderUnavailableCause",
    503,
  ],
  [
    CODEX,
    "You’ve hit your usage limit. Try again at 3:00 PM.",
    "AIProviderUsageLimitReachedCause",
    undefined,
  ],
  [
    CODEX,
    "Selected model is at capacity. Please try a different model.",
    "AIProviderOverloadedCause",
    undefined,
  ],
  [
    CODEX,
    "We’re currently experiencing high demand, which may cause temporary errors.",
    "AIProviderUnavailableCause",
    undefined,
  ],
  [
    CODEX,
    "Quota exceeded. Check your plan and billing details.",
    "AIProviderBillingCause",
    undefined,
  ],
  [CODEX, "codex turn failed", "AiMessageStreamOpaqueCause", undefined],
] as const;

describe("classifyHarnessFailure", () => {
  it.each(CASES)("classifies %s %j as %s", (provider, error, tag, status) => {
    const cause = classifyHarnessFailure({ error, provider });

    expect(cause._tag).toBe(tag);
    expect("status" in cause ? Option.getOrUndefined(cause.status) : undefined).toBe(status);
    expect("provider" in cause ? cause.provider : provider).toBe(provider);
  });

  it("reads the message of a thrown or serialised bridge error", () => {
    const thrown = classifyHarnessFailure({
      error: new Error("HTTP 401: authentication_failed"),
      provider: CLAUDE,
    });
    const serialised = classifyHarnessFailure({
      error: { name: "Error", message: "rate_limit", stack: "at bridge" },
      provider: CLAUDE,
    });

    expect(thrown._tag).toBe("AIProviderCredentialsRejectedCause");
    expect(serialised._tag).toBe("AIProviderRateLimitedCause");
  });

  it("marks revoked credentials", () => {
    const cause = classifyHarnessFailure({
      error: "API Error: 401 OAuth token has been revoked",
      provider: CLAUDE,
    });

    expect(cause).toMatchObject({ _tag: "AIProviderCredentialsRejectedCause", revoked: true });
  });

  it("keeps the provider's own words on a rejected request, redacted and capped", () => {
    const cause = classifyHarnessFailure({
      error: `HTTP 400: invalid_request  prompt is too long  sk-ant-api03-${"x".repeat(40)} ${"y".repeat(400)}`,
      provider: CLAUDE,
    });

    if (cause._tag !== "AIProviderRequestRejectedCause") {
      throw new Error(`Expected a rejected request, got ${cause._tag}`);
    }

    const text = Option.getOrThrow(cause.providerMessage);

    expect(text).toMatch(/^HTTP 400: invalid_request prompt is too long \[Redacted\] y/);
    expect(text).not.toContain("sk-ant-api03-");
    expect(text.endsWith("…")).toBe(true);
    expect(text.length).toBe(300);
  });

  it("falls back to the opaque cause for values without a message", () => {
    expect(classifyHarnessFailure({ error: 42, provider: CODEX })._tag).toBe(
      "AiMessageStreamOpaqueCause",
    );
  });
});
