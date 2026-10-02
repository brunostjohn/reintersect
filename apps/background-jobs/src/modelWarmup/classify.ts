import type { UsageSnapshot } from "@reintersect/effect/ai";
import type { ModelWarmupAnalyticsOutcome } from "@reintersect/effect/services";
import type {
  CodexReadsOptions,
  CodexUsageRead,
  ModelWarmupOutcome,
  ObservedAccountOptions,
  PreSendCheck,
  PreSendOptions,
  SessionStartOptions,
  SessionVerdictOptions,
  UsageWindow,
  WarmupAccountState,
  WarmupVerdict,
} from "./types";
import { ModelProvider } from "@reintersect/database";
import { hasNoSessionWindow, SESSION_WINDOW } from "@reintersect/effect/utils";
import { Array, DateTime, Duration, Match, Option, pipe } from "effect";

const SESSION_WINDOW_MILLIS = Duration.toMillis(SESSION_WINDOW);

const SENT_RESET_TOLERANCE_MILLIS = Duration.toMillis(Duration.minutes(2));

const HOUR_FLOOR_TOLERANCE_MILLIS = Duration.toMillis(Duration.minutes(1));

const STABLE_RESET_TOLERANCE_MILLIS = Duration.toMillis(Duration.seconds(2));

const UNVERIFIED: WarmupVerdict = { outcome: "Unverified", resetsAt: Option.none() };

const EXHAUSTED_PERCENT = 100;

const ANALYTICS_OUTCOMES: Record<ModelWarmupOutcome, ModelWarmupAnalyticsOutcome> = {
  Started: "started",
  AlreadyRunning: "already_running",
  NoSessionWindow: "no_session_window",
  NeedsReconnect: "needs_reconnect",
  Limited: "limited",
  Unverified: "unverified",
  Failed: "failed",
  Missed: "missed",
};

const codexResetFixed = (resetsAt: number, observedAt: Date | null) =>
  Option.exists(
    Option.fromNullable(observedAt),
    (observed) =>
      resetsAt < observed.getTime() + SESSION_WINDOW_MILLIS - SENT_RESET_TOLERANCE_MILLIS,
  );

const sessionRunning = (account: WarmupAccountState, now: number) =>
  pipe(
    Option.fromNullable(account.sessionResetsAt),
    Option.map((resetsAt) => resetsAt.getTime()),
    Option.filter((resetsAt) => resetsAt > now),
    Option.exists((resetsAt) =>
      Match.value(account.provider).pipe(
        Match.when(ModelProvider.AnthropicClaudeCode, () => true),
        Match.when(
          ModelProvider.OpenAICodex,
          () =>
            (account.sessionUsedPercent ?? 0) > 0 ||
            codexResetFixed(resetsAt, account.usageObservedAt),
        ),
        Match.exhaustive,
      ),
    ),
  );

const weeklyLimitCurrent = (account: WarmupAccountState, now: number) =>
  (account.weeklyUsedPercent ?? 0) >= EXHAUSTED_PERCENT &&
  Option.exists(
    Option.fromNullable(account.weeklyResetsAt),
    (resetsAt) => resetsAt.getTime() > now,
  );

const PRE_SEND_CHECKS: ReadonlyArray<PreSendCheck> = [
  { outcome: "NeedsReconnect", applies: ({ account }) => account.refreshFailedAt !== null },
  {
    outcome: "Limited",
    applies: ({ account, now }) => account.usingExtraUsage && weeklyLimitCurrent(account, now),
  },
  { outcome: "AlreadyRunning", applies: ({ account, now }) => sessionRunning(account, now) },
  {
    outcome: "Limited",
    applies: ({ account, now }) =>
      Option.exists(Option.fromNullable(account.limitedUntil), (until) => until.getTime() > now),
  },
  { outcome: "NoSessionWindow", applies: ({ account }) => hasNoSessionWindow(account) },
];

export const preSendOutcome = (options: PreSendOptions) =>
  pipe(
    PRE_SEND_CHECKS,
    Array.findFirst(({ applies }) => applies(options)),
    Option.map(({ outcome }) => outcome),
  );

const windowColumns = (window: Option.Option<UsageWindow>) => ({
  usedPercent: Option.getOrNull(Option.map(window, ({ usedPercent }) => usedPercent)),
  resetsAt: Option.getOrNull(Option.flatMap(window, ({ resetsAt }) => resetsAt)),
});

export const observedAccount = ({ account, usage, now }: ObservedAccountOptions) => {
  const session = windowColumns(usage.session);
  const weekly = windowColumns(usage.weekly);

  return {
    ...account,
    sessionUsedPercent: session.usedPercent,
    sessionResetsAt: session.resetsAt,
    weeklyUsedPercent: weekly.usedPercent,
    weeklyResetsAt: weekly.resetsAt,
    usingExtraUsage: usage.usingExtraUsage,
    usageObservedAt: new Date(now),
  };
};

const startOfUtcHour = (instant: number) =>
  DateTime.unsafeMake(instant).pipe(DateTime.startOf("hour"), DateTime.toEpochMillis);

export const sessionStartedBySend = ({ sentAt, resetsAt }: SessionStartOptions) =>
  Math.abs(resetsAt - (sentAt + SESSION_WINDOW_MILLIS)) <= SENT_RESET_TOLERANCE_MILLIS ||
  Math.abs(resetsAt - (startOfUtcHour(sentAt) + SESSION_WINDOW_MILLIS)) <=
    HOUR_FLOOR_TOLERANCE_MILLIS;

const consecutiveReads = (reads: ReadonlyArray<CodexUsageRead>) =>
  Array.zip(reads, Array.drop(reads, 1));

const sameReset = ([previous, next]: readonly [CodexUsageRead, CodexUsageRead]) =>
  Math.abs(previous.resetsAt - next.resetsAt) <= STABLE_RESET_TOLERANCE_MILLIS;

const anyUsage = (reads: ReadonlyArray<CodexUsageRead>) =>
  Array.some(reads, ({ usedPercent }) => usedPercent > 0);

const codexRegistered = ({ sentAt, reads }: CodexReadsOptions) =>
  anyUsage(reads) ||
  Array.some(
    consecutiveReads(reads),
    (pair) => sameReset(pair) && sessionStartedBySend({ sentAt, resetsAt: pair[1].resetsAt }),
  );

export const codexVerdict = ({ sentAt, reads }: CodexReadsOptions): WarmupVerdict =>
  Option.match(Array.last(reads), {
    onNone: () => UNVERIFIED,
    onSome: ({ resetsAt }) => {
      const reset = Option.some(new Date(resetsAt));

      if (codexRegistered({ sentAt, reads }) && sessionStartedBySend({ sentAt, resetsAt })) {
        return { outcome: "Started", resetsAt: reset };
      }

      if (anyUsage(reads) || Array.some(consecutiveReads(reads), sameReset)) {
        return { outcome: "AlreadyRunning", resetsAt: reset };
      }

      return UNVERIFIED;
    },
  });

export const sessionVerdict = ({ sentAt, session }: SessionVerdictOptions): WarmupVerdict =>
  pipe(
    session,
    Option.flatMap(({ resetsAt }) => resetsAt),
    Option.match({
      onNone: () => UNVERIFIED,
      onSome: (resetsAt) => ({
        outcome: sessionStartedBySend({ sentAt, resetsAt: resetsAt.getTime() })
          ? "Started"
          : "AlreadyRunning",
        resetsAt: Option.some(resetsAt),
      }),
    }),
  );

export const sessionRead = (usage: UsageSnapshot) =>
  Option.flatMap(usage.session, ({ usedPercent, resetsAt }) =>
    Option.map(resetsAt, (reset) => ({ usedPercent, resetsAt: reset.getTime() })),
  );

export const toAnalyticsOutcome = (outcome: ModelWarmupOutcome) => ANALYTICS_OUTCOMES[outcome];
