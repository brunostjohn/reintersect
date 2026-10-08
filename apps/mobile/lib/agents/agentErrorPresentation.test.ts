/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { AgentErrorData } from "@reintersect/background-jobs/ai";
import type { LimitAccount } from "./agentErrorPresentation";
import { Option } from "effect";
import {
  accountReadyFor,
  agentErrorStatusLine,
  errorActions,
  formatResetIn,
  formatResumeAt,
  isAgentNote,
  nextAccountTick,
  nextClockTick,
  resumeScheduled,
  retryProgress,
  waitsOnLimitReset,
} from "./agentErrorPresentation";

jest.mock("@/lib/calendarTime", () => ({ CLOCK_HOUR_OPTIONS: {} }));

const NOW_SECONDS = 1_700_000_000;
const NOW_MS = NOW_SECONDS * 1000;
const CLOCK = { nowMs: NOW_MS, accountReady: false };
const ACTIONS = {
  retry: false,
  reconnect: false,
  freshSession: false,
  resumeLater: false,
  addAccount: false,
};

const error = (overrides: Partial<AgentErrorData> = {}): AgentErrorData => ({
  kind: "provider-overloaded",
  phase: "failed",
  provider: "AnthropicClaudeCode",
  title: "Claude is overloaded",
  retryable: true,
  ...overrides,
});

const account = (fields: Partial<LimitAccount> = {}): LimitAccount => ({
  provider: "AnthropicClaudeCode",
  ...fields,
});

it("reports attempt progress only while retrying", () => {
  expect(retryProgress(error({ phase: "retrying", attempt: 1, maxAttempts: 3 }))).toBe(
    "Attempt 1 of 3",
  );
  expect(retryProgress(error({ attempt: 1, maxAttempts: 3 }))).toBeUndefined();
  expect(retryProgress(error({ phase: "retrying" }))).toBeUndefined();
});

it("formats the provider reset window from epoch seconds", () => {
  expect(formatResetIn(NOW_SECONDS - 5, NOW_SECONDS)).toBe("now");
  expect(formatResetIn(NOW_SECONDS + 45 * 60, NOW_SECONDS)).toBe("in 45 minutes");
  expect(formatResetIn(NOW_SECONDS + 4 * 3600, NOW_SECONDS)).toBe("in 4 hours");
});

it("joins progress and reset into one status line", () => {
  expect(
    agentErrorStatusLine(
      error({ phase: "retrying", attempt: 2, maxAttempts: 3, resetsAt: NOW_SECONDS + 45 * 60 }),
      NOW_SECONDS,
    ),
  ).toBe("Attempt 2 of 3 · Resets in 45 minutes");
  expect(agentErrorStatusLine(error(), NOW_SECONDS)).toBeUndefined();
});

describe("errorActions", () => {
  it("offers a retry, plus settings for credential and billing failures", () => {
    expect(errorActions(error(), CLOCK)).toEqual({ ...ACTIONS, retry: true });
    expect(errorActions(error({ kind: "provider-credentials" }), CLOCK)).toEqual({
      ...ACTIONS,
      retry: true,
      reconnect: true,
    });
  });

  it("offers nothing while retrying or once recovered", () => {
    expect(errorActions(error({ phase: "retrying" }), CLOCK)).toEqual(ACTIONS);
    expect(errorActions(error({ phase: "recovered" }), CLOCK)).toEqual(ACTIONS);
  });

  it("offers only a fresh session when the earlier session is gone", () => {
    expect(errorActions(error({ kind: "session-unrecoverable" }), CLOCK)).toEqual({
      ...ACTIONS,
      freshSession: true,
    });
  });

  it("hides the retry on a limit until it resets, offering resume later and another account", () => {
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
  });

  it("brings the retry back once the limit resets or another account is ready", () => {
    const limited = error({
      kind: "provider-usage-limit",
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

it("treats account switches and opened drafts as quiet notes", () => {
  expect(isAgentNote(error({ kind: "account-switched", phase: "recovered" }))).toBe(true);
  expect(isAgentNote(error({ kind: "draft-published", phase: "recovered" }))).toBe(true);
  expect(isAgentNote(error({ phase: "recovered" }))).toBe(false);
  expect(isAgentNote({})).toBe(false);
});

it("waits on a limit reset only for a failed usage limit with a known reset", () => {
  expect(waitsOnLimitReset(error({ kind: "provider-usage-limit", resetsAt: 1 }))).toBe(true);
  expect(waitsOnLimitReset(error({ kind: "provider-usage-limit" }))).toBe(false);
  expect(waitsOnLimitReset(error({ kind: "stream-failed", resetsAt: 1 }))).toBe(false);
});

it("is scheduled only while the planned resume is still ahead", () => {
  const scheduled = error({ kind: "provider-usage-limit", nextAttemptAt: NOW_MS + 1 });

  expect(resumeScheduled(scheduled, NOW_MS)).toBe(true);
  expect(resumeScheduled(scheduled, NOW_MS + 2)).toBe(false);
  expect(resumeScheduled(error({ nextAttemptAt: NOW_MS + 1 }), 0)).toBe(false);
});

it("wakes at the nearest reset or planned resume, capped at a day", () => {
  expect(
    nextClockTick({ resetsAt: NOW_SECONDS + 60, nextAttemptAt: NOW_MS + 120_000 }, NOW_MS),
  ).toStrictEqual(Option.some(60_000));
  expect(nextClockTick({ resetsAt: NOW_SECONDS + 7 * 86_400 }, NOW_MS)).toStrictEqual(
    Option.some(86_400_000),
  );
  expect(nextClockTick({ resetsAt: NOW_SECONDS - 1 }, NOW_MS)).toStrictEqual(Option.none());
});

describe("accounts", () => {
  it("finds a connected account for the provider that isn't limited", () => {
    expect(
      accountReadyFor({ provider: "AnthropicClaudeCode", accounts: [account()], nowMs: NOW_MS }),
    ).toBe(true);
    expect(
      accountReadyFor({
        provider: "AnthropicClaudeCode",
        accounts: [
          account({ limitedUntil: NOW_MS + 60_000 }),
          account({ weeklyUsedPercent: 100, weeklyResetsAt: NOW_MS + 60_000 }),
          account({ refreshFailedAt: NOW_MS - 1 }),
          account({ provider: "OpenAICodex" }),
        ],
        nowMs: NOW_MS,
      }),
    ).toBe(false);
    expect(
      accountReadyFor({
        provider: "AnthropicClaudeCode",
        accounts: [
          account({ weeklyUsedPercent: 100, weeklyResetsAt: NOW_MS + 1, usingExtraUsage: true }),
        ],
        nowMs: NOW_MS,
      }),
    ).toBe(true);
  });

  it("wakes when the provider's next account limit or usage window lifts", () => {
    expect(
      nextAccountTick({
        provider: "AnthropicClaudeCode",
        accounts: [
          account({ limitedUntil: NOW_MS + 90_000 }),
          account({ sessionUsedPercent: 100, sessionResetsAt: NOW_MS + 30_000 }),
          account({ provider: "OpenAICodex", limitedUntil: NOW_MS + 1000 }),
          account({ limitedUntil: NOW_MS - 1 }),
        ],
        nowMs: NOW_MS,
      }),
    ).toStrictEqual(Option.some(30_000));
    expect(
      nextAccountTick({
        provider: "AnthropicClaudeCode",
        accounts: [account({ limitedUntil: NOW_MS - 1 })],
        nowMs: NOW_MS,
      }),
    ).toStrictEqual(Option.none());
  });
});

it("says when the reply picks back up, by day when it isn't today", () => {
  const timeOf = (ms: number) =>
    new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(ms);
  const now = new Date(2026, 9, 6, 9, 0).getTime();
  const today = new Date(2026, 9, 6, 15, 41).getTime();
  const tomorrow = new Date(2026, 9, 7, 8, 5).getTime();
  const later = new Date(2026, 9, 9, 8, 5).getTime();

  expect(formatResumeAt(today, now)).toBe(`Picks back up at ${timeOf(today)}`);
  expect(formatResumeAt(tomorrow, now)).toBe(`Picks back up tomorrow at ${timeOf(tomorrow)}`);
  expect(formatResumeAt(later, now)).toMatch(/^Picks back up .+ at /);
});
