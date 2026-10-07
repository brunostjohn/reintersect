import type { AgentErrorData, AgentErrorKind } from "@reintersect/background-jobs/ai";
import type { ModelProvider } from "@reintersect/database";
import type { ConnectedProviderRecord } from "$lib/components/ui/settings/parts/agents/providerRow";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, Order, pipe } from "effect";
import { needsReconnect } from "$lib/components/ui/settings/parts/agents/providerRow";

export interface AgentErrorActions {
  readonly retry: boolean;
  readonly reconnect: boolean;
  readonly freshSession: boolean;
  readonly resumeLater: boolean;
  readonly addAccount: boolean;
}

export interface AgentErrorClock {
  readonly nowMs: number;
  readonly accountReady: boolean;
}

const RECONNECT_KINDS: readonly AgentErrorKind[] = ["provider-credentials", "provider-billing"];
const REGENERATE_KINDS: readonly AgentErrorKind[] = ["provider-declined", "provider-rejected"];
const NOTE_KINDS: readonly AgentErrorKind[] = ["account-switched", "draft-published"];
const NO_ACTIONS: AgentErrorActions = {
  retry: false,
  reconnect: false,
  freshSession: false,
  resumeLater: false,
  addAccount: false,
};
const DAY_MS = 86_400_000;
const FULL_PERCENT = 100;

export const isAgentNote = ({ kind, phase }: Partial<AgentErrorData>) =>
  phase === "recovered" && kind !== undefined && NOTE_KINDS.includes(kind);

const resetPending = ({ kind, resetsAt }: Partial<AgentErrorData>, nowMs: number) =>
  kind === "provider-usage-limit" && resetsAt !== undefined && resetsAt * 1000 > nowMs;

export const waitsOnLimitReset = ({ kind, phase, resetsAt }: Partial<AgentErrorData>) =>
  phase === "failed" && kind === "provider-usage-limit" && resetsAt !== undefined;

export const resumeScheduled = (data: Partial<AgentErrorData>, nowMs: number) =>
  data.phase === "failed" &&
  data.kind === "provider-usage-limit" &&
  data.nextAttemptAt !== undefined &&
  data.nextAttemptAt > nowMs;

type Timestamp = ConnectedProviderRecord["limitedUntil"];

const timestampMs = (value: Timestamp) =>
  Option.map(Option.fromNullable(value), (at) => (at instanceof Date ? at.getTime() : at));

const windowFull = (usedPercent: number | null | undefined, resetsAt: Timestamp, nowMs: number) =>
  (usedPercent ?? 0) >= FULL_PERCENT && Option.exists(timestampMs(resetsAt), (at) => at > nowMs);

const accountLimited = (account: ConnectedProviderRecord, nowMs: number) =>
  Option.exists(timestampMs(account.limitedUntil), (until) => until > nowMs) ||
  (account.usingExtraUsage !== true &&
    (windowFull(account.sessionUsedPercent, account.sessionResetsAt, nowMs) ||
      windowFull(account.weeklyUsedPercent, account.weeklyResetsAt, nowMs)));

export interface AccountReadyOptions {
  readonly provider: ModelProvider | null | undefined;
  readonly accounts: ReadonlyArray<ConnectedProviderRecord>;
  readonly nowMs: number;
}

export const accountReadyFor = ({ provider, accounts, nowMs }: AccountReadyOptions) =>
  Array.some(
    accounts,
    (account) =>
      account.provider === provider && !needsReconnect(account) && !accountLimited(account, nowMs),
  );

export const errorRecovery = (kind: AgentErrorKind) =>
  Match.value(kind).pipe(
    Match.when("session-unrecoverable", () => "fresh-session" as const),
    Match.when(
      (value) => REGENERATE_KINDS.includes(value),
      () => "regenerate" as const,
    ),
    Match.orElse(() => "continue" as const),
  );

/**
 * `retryable` decides whether the worker retries on its own; it never hides the manual button,
 * except on a usage limit whose reset is still ahead and no other account is ready to take over.
 */
export const errorActions = (
  data: Partial<AgentErrorData>,
  { nowMs, accountReady }: AgentErrorClock,
): AgentErrorActions => {
  const { kind, phase } = data;

  if (phase !== "failed" || kind === undefined) return NO_ACTIONS;
  if (kind === "session-unrecoverable") return { ...NO_ACTIONS, freshSession: true };
  if (resetPending(data, nowMs) && !accountReady) {
    return {
      ...NO_ACTIONS,
      resumeLater: data.failedStreamId !== undefined && data.nextAttemptAt === undefined,
      addAccount: true,
    };
  }

  return { ...NO_ACTIONS, retry: true, reconnect: RECONNECT_KINDS.includes(kind) };
};

const delayUntilEarliest = (instants: ReadonlyArray<number>, nowMs: number) =>
  pipe(
    Array.filter(instants, (at) => at > nowMs),
    Array.match({
      onEmpty: () => Option.none<number>(),
      onNonEmpty: (upcoming) =>
        Option.some(Math.min(Array.min(upcoming, Order.number) - nowMs, DAY_MS)),
    }),
  );

export const nextClockTick = (
  { resetsAt, nextAttemptAt }: Partial<AgentErrorData>,
  nowMs: number,
) =>
  delayUntilEarliest(
    Array.filter(
      [resetsAt === undefined ? undefined : resetsAt * 1000, nextAttemptAt],
      (at): at is number => at !== undefined,
    ),
    nowMs,
  );

export const nextAccountTick = ({ provider, accounts, nowMs }: AccountReadyOptions) =>
  delayUntilEarliest(
    pipe(
      Array.filter(accounts, (account) => account.provider === provider),
      Array.flatMap(({ limitedUntil, sessionResetsAt, weeklyResetsAt }) => [
        limitedUntil,
        sessionResetsAt,
        weeklyResetsAt,
      ]),
      Array.filterMap(timestampMs),
    ),
    nowMs,
  );

const MINUTE = 60;
const HOUR = MINUTE * 60;
const DAY = HOUR * 24;

/** `resetsAt` is the provider's own epoch-second reset, so both sides are seconds here. */
export const formatResetIn = (resetsAtSeconds: number, nowSeconds: number) => {
  const remaining = Math.round(resetsAtSeconds - nowSeconds);

  if (remaining <= 0) return m.common_time_now();
  if (remaining < MINUTE) return m.agents_activity_error_resets_in_seconds({ count: remaining });
  if (remaining < HOUR) {
    return m.common_time_in_minutes({ count: Math.round(remaining / MINUTE) });
  }
  if (remaining < DAY) {
    return m.common_time_in_hours({ count: Math.round(remaining / HOUR) });
  }

  return m.agents_activity_error_resets_in_days({ count: Math.round(remaining / DAY) });
};

export const retryProgress = ({ phase, attempt, maxAttempts }: Partial<AgentErrorData>) =>
  phase === "retrying" && attempt !== undefined && maxAttempts !== undefined
    ? m.agents_activity_error_attempt_progress({ attempt, maxAttempts })
    : undefined;

const localDay = (ms: number) => {
  const date = new Date(ms);

  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
};

export const formatResumeAt = (resumeAtMs: number, nowMs: number) => {
  const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(
    resumeAtMs,
  );
  const daysAway = localDay(resumeAtMs) - localDay(nowMs);

  if (daysAway <= 0) return m.agents_errors_resumes_today({ time });
  if (daysAway === 1) return m.agents_errors_resumes_tomorrow({ time });

  const day = new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(resumeAtMs);

  return m.agents_errors_resumes_day({ day, time });
};
