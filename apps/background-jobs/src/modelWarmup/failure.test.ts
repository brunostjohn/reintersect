import { describe, expect, it } from "@effect/vitest";
import { ModelProvider } from "@reintersect/database";
import {
  AIAPICallErrorCause,
  AiGenerateTextCause,
  ModelCredentialsMissingError,
} from "@reintersect/effect/errors";
import { APICallError } from "ai";
import { Option } from "effect";
import { failureOutcome, generationFailure, isTransientFailure } from "./failure";
import { WarmupSendFailed } from "./types";

const NOW = Date.parse("2026-10-02T06:00:00.000Z");

const NOW_SECONDS = NOW / 1000;

interface FailureFixture {
  readonly status?: number;
  readonly headers?: Record<string, string>;
  readonly body?: string;
}

const apiFailure = (provider: ModelProvider, { status, headers, body }: FailureFixture) =>
  generationFailure({
    cause: new AIAPICallErrorCause({
      message: "API call error",
      originalError: Option.some(
        new APICallError({
          message: "call failed",
          url: "https://api.example.com/v1/messages",
          requestBodyValues: {},
          statusCode: status,
          responseHeaders: headers,
          responseBody: body,
        }),
      ),
    }),
    provider,
    now: NOW,
  });

const thrownFailure = (error: unknown) =>
  generationFailure({
    cause: new AiGenerateTextCause({
      message: "Failed to generate text",
      originalError: Option.some(error),
    }),
    provider: ModelProvider.AnthropicClaudeCode,
    now: NOW,
  });

describe("generationFailure", () => {
  it("asks for a reconnect when credentials are rejected", () => {
    const failure = apiFailure(ModelProvider.AnthropicClaudeCode, { status: 401 });

    expect(failure.reason).toBe("credentials_rejected");
    expect(failure.status).toStrictEqual(Option.some(401));
    expect(failureOutcome(failure)).toBe("NeedsReconnect");
  });

  it("reads a five-hour usage limit as an already running window", () => {
    const failure = apiFailure(ModelProvider.AnthropicClaudeCode, {
      status: 429,
      headers: {
        "anthropic-ratelimit-unified-status": "rejected",
        "anthropic-ratelimit-unified-reset": String(NOW_SECONDS + 3600),
        "anthropic-ratelimit-unified-representative-claim": "five_hour",
      },
    });

    expect(failure.reason).toBe("session_limit");
    expect(failureOutcome(failure)).toBe("AlreadyRunning");
  });

  it("reads a weekly usage limit as limited", () => {
    const failure = apiFailure(ModelProvider.AnthropicClaudeCode, {
      status: 429,
      headers: {
        "anthropic-ratelimit-unified-status": "rejected",
        "anthropic-ratelimit-unified-reset": String(NOW_SECONDS + 86_400),
        "anthropic-ratelimit-unified-representative-claim": "seven_day",
      },
    });

    expect(failure.reason).toBe("usage_limit");
    expect(failureOutcome(failure)).toBe("Limited");
  });

  it("reads a billing rejection as limited", () => {
    const failure = apiFailure(ModelProvider.AnthropicClaudeCode, {
      status: 400,
      body: '{"type":"error","error":{"type":"billing_error"}}',
    });

    expect(failure.reason).toBe("billing");
    expect(failureOutcome(failure)).toBe("Limited");
    expect(isTransientFailure(failure)).toBe(false);
  });

  it("reads a Codex five-hour usage limit as an already running window", () => {
    const failure = apiFailure(ModelProvider.OpenAICodex, {
      status: 429,
      headers: { "x-codex-primary-window-minutes": "300" },
      body: '{"error":{"type":"usage_limit_reached"}}',
    });

    expect(failureOutcome(failure)).toBe("AlreadyRunning");
  });

  it("treats overload, server errors and lost connections as transient failures", () => {
    const failures = [
      apiFailure(ModelProvider.AnthropicClaudeCode, { status: 529 }),
      apiFailure(ModelProvider.AnthropicClaudeCode, { status: 500 }),
      apiFailure(ModelProvider.AnthropicClaudeCode, {}),
    ];

    expect(failures.map(({ reason }) => reason)).toStrictEqual([
      "overloaded",
      "unavailable",
      "network",
    ]);
    expect(failures.map(failureOutcome)).toStrictEqual(["Failed", "Failed", "Failed"]);
    expect(failures.map(isTransientFailure)).toStrictEqual([true, true, true]);
  });

  it("asks for a reconnect when the pinned account has no credentials", () => {
    const failure = thrownFailure(
      new ModelCredentialsMissingError({ provider: ModelProvider.AnthropicClaudeCode }),
    );

    expect(failure.reason).toBe("credentials_missing");
    expect(failureOutcome(failure)).toBe("NeedsReconnect");
  });

  it("fails without a retry for anything unclassified", () => {
    const failure = thrownFailure(new Error("boom"));

    expect(failure.reason).toBe("unknown");
    expect(failureOutcome(failure)).toBe("Failed");
    expect(isTransientFailure(failure)).toBe(false);
  });

  it("leaves a timed out send unverified and out of the retry path", () => {
    const failure = new WarmupSendFailed({ reason: "timeout", status: Option.none() });

    expect(failureOutcome(failure)).toBe("Unverified");
    expect(isTransientFailure(failure)).toBe(false);
  });
});
