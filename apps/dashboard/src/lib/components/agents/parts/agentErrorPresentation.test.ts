import type { AgentErrorData } from "@reintersect/background-jobs/ai";
import { describe, expect, it } from "vitest";
import {
  errorActions,
  errorRecovery,
  formatResetIn,
  retryProgress,
} from "./agentErrorPresentation";

const NOW_SECONDS = 1_700_000_000;

const error = (overrides: Partial<AgentErrorData> = {}): AgentErrorData => ({
  kind: "provider-overloaded",
  phase: "failed",
  provider: "AnthropicClaudeCode",
  title: "Anthropic is overloaded",
  retryable: true,
  ...overrides,
});

describe("errorActions", () => {
  it("offers a retry on any failed message", () => {
    expect(errorActions(error())).toEqual({
      retry: true,
      reconnect: false,
      freshSession: false,
    });
  });

  it("still offers a retry the worker would not have taken itself", () => {
    expect(errorActions(error({ kind: "provider-usage-limit", retryable: false }))).toEqual({
      retry: true,
      reconnect: false,
      freshSession: false,
    });
    expect(errorActions(error({ kind: "provider-rejected", retryable: false }))).toEqual({
      retry: true,
      reconnect: false,
      freshSession: false,
    });
  });

  it("offers nothing while a retry is already in flight", () => {
    expect(errorActions(error({ phase: "retrying" }))).toEqual({
      retry: false,
      reconnect: false,
      freshSession: false,
    });
  });

  it("offers nothing on a recovered error", () => {
    expect(errorActions(error({ phase: "recovered" }))).toEqual({
      retry: false,
      reconnect: false,
      freshSession: false,
    });
  });

  it("adds a route to settings for credential and billing failures", () => {
    expect(errorActions(error({ kind: "provider-credentials", retryable: false }))).toEqual({
      retry: true,
      reconnect: true,
      freshSession: false,
    });
    expect(errorActions(error({ kind: "provider-billing", retryable: false }))).toEqual({
      retry: true,
      reconnect: true,
      freshSession: false,
    });
  });

  it("offers only a fresh session when the earlier session could not be restored", () => {
    expect(errorActions(error({ kind: "session-unrecoverable", retryable: false }))).toEqual({
      retry: false,
      reconnect: false,
      freshSession: true,
    });
    expect(errorActions(error({ kind: "session-unrecoverable", phase: "recovered" }))).toEqual({
      retry: false,
      reconnect: false,
      freshSession: false,
    });
  });
});

describe("errorRecovery", () => {
  it("continues the failed reply for provider and internal failures", () => {
    expect(errorRecovery("provider-billing")).toBe("continue");
    expect(errorRecovery("provider-rate-limit")).toBe("continue");
    expect(errorRecovery("provider-usage-limit")).toBe("continue");
    expect(errorRecovery("provider-credentials")).toBe("continue");
    expect(errorRecovery("provider-overloaded")).toBe("continue");
    expect(errorRecovery("provider-unavailable")).toBe("continue");
    expect(errorRecovery("internal")).toBe("continue");
  });

  it("throws the partial reply away only when resending it would fail the same way", () => {
    expect(errorRecovery("provider-declined")).toBe("regenerate");
    expect(errorRecovery("provider-rejected")).toBe("regenerate");
  });

  it("starts a fresh session before continuing when the earlier one is gone", () => {
    expect(errorRecovery("session-unrecoverable")).toBe("fresh-session");
  });
});

describe("formatResetIn", () => {
  it("reads seconds, minutes, hours and days at human scale", () => {
    expect(formatResetIn(NOW_SECONDS + 30, NOW_SECONDS)).toBe("in 30 seconds");
    expect(formatResetIn(NOW_SECONDS + 600, NOW_SECONDS)).toBe("in 10 minutes");
    expect(formatResetIn(NOW_SECONDS + 7200, NOW_SECONDS)).toBe("in 2 hours");
    expect(formatResetIn(NOW_SECONDS + 172_800, NOW_SECONDS)).toBe("in 2 days");
  });

  it("does not pluralise a single unit", () => {
    expect(formatResetIn(NOW_SECONDS + 1, NOW_SECONDS)).toBe("in 1 second");
    expect(formatResetIn(NOW_SECONDS + 3600, NOW_SECONDS)).toBe("in 1 hour");
  });

  it("says now once the window has already rolled over", () => {
    expect(formatResetIn(NOW_SECONDS - 10, NOW_SECONDS)).toBe("now");
  });
});

describe("retryProgress", () => {
  it("counts the attempt while retrying", () => {
    expect(retryProgress(error({ phase: "retrying", attempt: 2, maxAttempts: 4 }))).toBe(
      "Attempt 2 of 4",
    );
  });

  it("says nothing when the error is not a retry in flight", () => {
    expect(retryProgress(error({ attempt: 2, maxAttempts: 4 }))).toBeUndefined();
  });

  it("says nothing when the attempt was never recorded", () => {
    expect(retryProgress(error({ phase: "retrying" }))).toBeUndefined();
  });
});
