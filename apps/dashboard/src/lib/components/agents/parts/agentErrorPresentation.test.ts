import type { AgentErrorData } from "@reintersect/background-jobs/ai";
import type { ConnectedProviderRecord } from "$lib/components/ui/settings/parts/agents/providerRow";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  accountReadyFor,
  errorActions,
  errorRecovery,
  formatResetIn,
  formatResumeAt,
  isAgentNote,
  nextAccountTick,
  nextClockTick,
  resumeScheduled,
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

const CLOCK = { nowMs: NOW_SECONDS * 1000, accountReady: false };

const ACTIONS = {
  retry: false,
  reconnect: false,
  freshSession: false,
  resumeLater: false,
  addAccount: false,
};

describe("errorActions", () => {
  it("offers a retry on any failed message", () => {
    expect(errorActions(error(), CLOCK)).toEqual({ ...ACTIONS, retry: true });
  });

  it("still offers a retry the worker would not have taken itself", () => {
    expect(errorActions(error({ kind: "provider-usage-limit", retryable: false }), CLOCK)).toEqual({
      ...ACTIONS,
      retry: true,
    });
    expect(errorActions(error({ kind: "provider-rejected", retryable: false }), CLOCK)).toEqual({
      ...ACTIONS,
      retry: true,
    });
  });

  it("offers nothing while a retry is already in flight", () => {
    expect(errorActions(error({ phase: "retrying" }), CLOCK)).toEqual(ACTIONS);
  });

  it("offers nothing on a recovered error", () => {
    expect(errorActions(error({ phase: "recovered" }), CLOCK)).toEqual(ACTIONS);
  });

  it("adds a route to settings for credential and billing failures", () => {
    expect(errorActions(error({ kind: "provider-credentials", retryable: false }), CLOCK)).toEqual({
      ...ACTIONS,
      retry: true,
      reconnect: true,
    });
    expect(errorActions(error({ kind: "provider-billing", retryable: false }), CLOCK)).toEqual({
      ...ACTIONS,
      retry: true,
      reconnect: true,
    });
  });

  it("offers only a fresh session when the earlier session could not be restored", () => {
    expect(errorActions(error({ kind: "session-unrecoverable", retryable: false }), CLOCK)).toEqual(
      { ...ACTIONS, freshSession: true },
    );
    expect(
      errorActions(error({ kind: "session-unrecoverable", phase: "recovered" }), CLOCK),
    ).toEqual(ACTIONS);
  });

  it("hides the retry on a limit until it resets, and offers to resume later instead", () => {
    const limited = error({
      kind: "provider-usage-limit",
      retryable: false,
      resetsAt: NOW_SECONDS + 9 * 3600,
      failedStreamId: "stream-1",
    });

    expect(errorActions(limited, CLOCK)).toEqual({
      ...ACTIONS,
      resumeLater: true,
      addAccount: true,
    });
    expect(errorActions({ ...limited, nextAttemptAt: 1 }, CLOCK)).toEqual({
      ...ACTIONS,
      addAccount: true,
    });
    expect(
      errorActions(
        error({ kind: "provider-usage-limit", retryable: false, resetsAt: NOW_SECONDS + 60 }),
        CLOCK,
      ),
    ).toEqual({ ...ACTIONS, addAccount: true });
  });

  it("brings the retry back once the limit resets or another account is ready", () => {
    const limited = error({
      kind: "provider-usage-limit",
      retryable: false,
      resetsAt: NOW_SECONDS + 60,
      failedStreamId: "stream-1",
    });

    expect(errorActions(limited, { ...CLOCK, nowMs: (NOW_SECONDS + 61) * 1000 })).toEqual({
      ...ACTIONS,
      retry: true,
    });
    expect(errorActions(limited, { ...CLOCK, accountReady: true })).toEqual({
      ...ACTIONS,
      retry: true,
    });
  });
});

describe("isAgentNote", () => {
  it("treats account switches and opened drafts as quiet notes", () => {
    expect(isAgentNote(error({ kind: "account-switched", phase: "recovered" }))).toBe(true);
    expect(isAgentNote(error({ kind: "draft-published", phase: "recovered" }))).toBe(true);
    expect(isAgentNote(error({ phase: "recovered" }))).toBe(false);
    expect(isAgentNote({})).toBe(false);
  });
});

describe("resumeScheduled", () => {
  it("is scheduled only while the planned resume is still ahead", () => {
    const scheduled = error({
      kind: "provider-usage-limit",
      nextAttemptAt: NOW_SECONDS * 1000 + 1,
    });

    expect(resumeScheduled(scheduled, NOW_SECONDS * 1000)).toBe(true);
    expect(resumeScheduled(scheduled, NOW_SECONDS * 1000 + 2)).toBe(false);
    expect(resumeScheduled(error({ nextAttemptAt: NOW_SECONDS * 1000 + 1 }), 0)).toBe(false);
  });
});

describe("nextClockTick", () => {
  it("wakes at the nearest reset or planned resume, capped at a day", () => {
    const nowMs = NOW_SECONDS * 1000;

    expect(
      nextClockTick({ resetsAt: NOW_SECONDS + 60, nextAttemptAt: nowMs + 120_000 }, nowMs),
    ).toStrictEqual(Option.some(60_000));
    expect(nextClockTick({ resetsAt: NOW_SECONDS + 7 * 86_400 }, nowMs)).toStrictEqual(
      Option.some(86_400_000),
    );
    expect(nextClockTick({ resetsAt: NOW_SECONDS - 1 }, nowMs)).toStrictEqual(Option.none());
  });
});

describe("accountReadyFor", () => {
  const nowMs = NOW_SECONDS * 1000;
  const account = (fields: Partial<ConnectedProviderRecord> = {}): ConnectedProviderRecord => ({
    id: "account-1",
    provider: "AnthropicClaudeCode",
    ...fields,
  });

  it("finds a connected account for the provider that isn't limited", () => {
    expect(accountReadyFor({ provider: "AnthropicClaudeCode", accounts: [account()], nowMs })).toBe(
      true,
    );
    expect(
      accountReadyFor({
        provider: "AnthropicClaudeCode",
        accounts: [account({ limitedUntil: nowMs - 1 })],
        nowMs,
      }),
    ).toBe(true);
  });

  it("ignores limited, full, disconnected and other-provider accounts", () => {
    const accounts = [
      account({ limitedUntil: nowMs + 60_000 }),
      account({ weeklyUsedPercent: 100, weeklyResetsAt: nowMs + 60_000 }),
      account({ refreshFailedAt: nowMs - 1 }),
      account({ provider: "OpenAICodex" }),
    ];

    expect(accountReadyFor({ provider: "AnthropicClaudeCode", accounts, nowMs })).toBe(false);
    expect(
      accountReadyFor({
        provider: "AnthropicClaudeCode",
        accounts: [
          account({ weeklyUsedPercent: 100, weeklyResetsAt: nowMs + 1, usingExtraUsage: true }),
        ],
        nowMs,
      }),
    ).toBe(true);
  });
});

describe("nextAccountTick", () => {
  const nowMs = NOW_SECONDS * 1000;
  const account = (fields: Partial<ConnectedProviderRecord>): ConnectedProviderRecord => ({
    id: "account-1",
    provider: "AnthropicClaudeCode",
    ...fields,
  });

  it("wakes when the provider's next account limit or usage window lifts", () => {
    expect(
      nextAccountTick({
        provider: "AnthropicClaudeCode",
        accounts: [
          account({ limitedUntil: nowMs + 90_000 }),
          account({ sessionUsedPercent: 100, sessionResetsAt: new Date(nowMs + 30_000) }),
          account({ provider: "OpenAICodex", limitedUntil: nowMs + 1000 }),
          account({ limitedUntil: nowMs - 1 }),
        ],
        nowMs,
      }),
    ).toStrictEqual(Option.some(30_000));
  });

  it("stays asleep when nothing for the provider lifts later", () => {
    expect(
      nextAccountTick({
        provider: "AnthropicClaudeCode",
        accounts: [account({ limitedUntil: nowMs - 1 })],
        nowMs,
      }),
    ).toStrictEqual(Option.none());
  });
});

describe("formatResumeAt", () => {
  const timeOf = (ms: number) =>
    new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(ms);

  it("says when the reply picks back up, by day when it isn't today", () => {
    const now = new Date(2026, 9, 6, 9, 0).getTime();
    const today = new Date(2026, 9, 6, 15, 41).getTime();
    const tomorrow = new Date(2026, 9, 7, 8, 5).getTime();
    const later = new Date(2026, 9, 9, 8, 5).getTime();

    expect(formatResumeAt(today, now)).toBe(`Picks back up at ${timeOf(today)}`);
    expect(formatResumeAt(tomorrow, now)).toBe(`Picks back up tomorrow at ${timeOf(tomorrow)}`);
    expect(formatResumeAt(later, now)).toMatch(/^Picks back up .+ at /);
    expect(formatResumeAt(later, now).endsWith(timeOf(later))).toBe(true);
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
