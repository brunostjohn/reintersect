import type { AgentErrorData, AgentErrorKind } from "@reintersect/background-jobs/ai";
import type { ModelProvider } from "@reintersect/database";
import { m } from "@reintersect/copy/messages";
import { Array, Option, Order, Predicate, pipe } from "effect";
import { CLOCK_HOUR_OPTIONS } from "@/lib/calendarTime";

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

export interface LimitAccount {
  readonly provider: ModelProvider;
  readonly refreshFailedAt?: number | null;
  readonly limitedUntil?: number | null;
  readonly usingExtraUsage?: boolean | null;
  readonly sessionUsedPercent?: number | null;
  readonly sessionResetsAt?: number | null;
  readonly weeklyUsedPercent?: number | null;
  readonly weeklyResetsAt?: number | null;
}

export interface AccountReadyOptions {
  readonly provider: ModelProvider | null | undefined;
  readonly accounts: readonly LimitAccount[];
  readonly nowMs: number;
}

const RECONNECT_KINDS: readonly AgentErrorKind[] = ["provider-credentials", "provider-billing"];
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

const upcoming = (at: number | null | undefined, nowMs: number) =>
  Predicate.isNotNullable(at) && at > nowMs;

const windowFull = (
  usedPercent: number | null | undefined,
  resetsAt: number | null | undefined,
  nowMs: number,
) => (usedPercent ?? 0) >= FULL_PERCENT && upcoming(resetsAt, nowMs);

const accountLimited = (account: LimitAccount, nowMs: number) =>
  upcoming(account.limitedUntil, nowMs) ||
  (account.usingExtraUsage !== true &&
    (windowFull(account.sessionUsedPercent, account.sessionResetsAt, nowMs) ||
      windowFull(account.weeklyUsedPercent, account.weeklyResetsAt, nowMs)));

export const accountReadyFor = ({ provider, accounts, nowMs }: AccountReadyOptions) =>
  Array.some(
    accounts,
    (account) =>
      account.provider === provider &&
      account.refreshFailedAt == null &&
      !accountLimited(account, nowMs),
  );

export const errorActions = (
  data: Partial<AgentErrorData>,
  { nowMs, accountReady }: AgentErrorClock,
): AgentErrorActions => {
  const { kind, phase } = data;

  if (phase !== "failed" || kind === undefined) return NO_ACTIONS;
  if (kind === "session-unrecoverable") return { ...NO_ACTIONS, freshSession: true };
  if (resetPending(data, nowMs) && !accountReady)
    return {
      ...NO_ACTIONS,
      resumeLater: data.failedStreamId !== undefined && data.nextAttemptAt === undefined,
      addAccount: true,
    };

  return { ...NO_ACTIONS, retry: true, reconnect: RECONNECT_KINDS.includes(kind) };
};

const delayUntilEarliest = (instants: readonly number[], nowMs: number) =>
  pipe(
    Array.filter(instants, (at) => at > nowMs),
    Array.match({
      onEmpty: () => Option.none<number>(),
      onNonEmpty: (later) => Option.some(Math.min(Array.min(later, Order.number) - nowMs, DAY_MS)),
    }),
  );

export const nextClockTick = (
  { resetsAt, nextAttemptAt }: Partial<AgentErrorData>,
  nowMs: number,
) =>
  delayUntilEarliest(
    Array.filter(
      [resetsAt === undefined ? undefined : resetsAt * 1000, nextAttemptAt],
      Predicate.isNotUndefined,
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
      Array.filter(Predicate.isNotNullable),
    ),
    nowMs,
  );

const MINUTE = 60;
const HOUR = MINUTE * 60;
const DAY = HOUR * 24;

export const formatResetIn = (resetsAtSeconds: number, nowSeconds: number) => {
  const remaining = Math.round(resetsAtSeconds - nowSeconds);

  if (remaining <= 0) return m.common_time_now();
  if (remaining < MINUTE) return m.agents_activity_error_resets_in_seconds({ count: remaining });
  if (remaining < HOUR) return m.common_time_in_minutes({ count: Math.round(remaining / MINUTE) });
  if (remaining < DAY) return m.common_time_in_hours({ count: Math.round(remaining / HOUR) });
  return m.agents_activity_error_resets_in_days({ count: Math.round(remaining / DAY) });
};

export const retryProgress = ({ phase, attempt, maxAttempts }: Partial<AgentErrorData>) =>
  phase === "retrying" && attempt !== undefined && maxAttempts !== undefined
    ? m.agents_activity_error_attempt_progress({ attempt, maxAttempts })
    : undefined;

export const agentErrorStatusLine = (data: Partial<AgentErrorData>, nowSeconds: number) => {
  const progress = retryProgress(data);
  const resets =
    data.resetsAt === undefined
      ? undefined
      : m.agents_activity_error_resets({ resetsIn: formatResetIn(data.resetsAt, nowSeconds) });
  const parts = Array.filter([progress, resets], Predicate.isNotUndefined);
  return parts.length > 0 ? parts.join(" · ") : undefined;
};

const localDay = (ms: number) => {
  const date = new Date(ms);

  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
};

export const formatResumeAt = (resumeAtMs: number, nowMs: number) => {
  const time = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
    ...CLOCK_HOUR_OPTIONS,
  }).format(resumeAtMs);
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
