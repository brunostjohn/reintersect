import type { GenerationContext, GoldActivity } from "#evals/slack/workspace/types";
import { type Array, DateTime } from "effect";

export const DAY_MS = 86_400_000;

type ActivityLevel = "dead" | "low" | "medium" | "high";

type ActivityMix = Partial<Readonly<Record<ActivityLevel, number>>>;

type LiveLevel = Exclude<ActivityLevel, "dead">;

interface LevelProfile {
  readonly maxDaysAgo: (windowDays: number) => number;
  readonly activeDays: (windowDays: number) => readonly [number, number];
  readonly perDay: readonly [number, number];
}

const LEVELS: Array.NonEmptyReadonlyArray<ActivityLevel> = ["dead", "low", "medium", "high"];

const PROFILES: Readonly<Record<LiveLevel, LevelProfile>> = {
  low: { maxDaysAgo: (windowDays) => windowDays - 5, activeDays: () => [1, 4], perDay: [1, 3] },
  medium: { maxDaysAgo: () => 10, activeDays: () => [5, 30], perDay: [2, 10] },
  high: {
    maxDaysAgo: () => 1,
    activeDays: (windowDays) => [Math.round(windowDays * 0.35), windowDays],
    perDay: [5, 40],
  },
};

const MAX_DEAD_DAYS = 900;

const MAX_DORMANT_DAYS = 30;

export const NEVER_ACTIVE: GoldActivity = {
  newestMessageAtMs: null,
  oldestInWindowAtMs: null,
  activeDaysInWindow: 0,
  recentMessageCount: 0,
};

const newestAt = (context: GenerationContext, daysAgo: number) =>
  context.nowMs - daysAgo * DAY_MS - context.prng.int(0, DAY_MS - 1);

const windowStartMs = (context: Pick<GenerationContext, "nowMs" | "windowDays">) =>
  context.nowMs - context.windowDays * DAY_MS;

const silentSince = (newestMessageAtMs: number): GoldActivity => ({
  newestMessageAtMs,
  oldestInWindowAtMs: null,
  activeDaysInWindow: 0,
  recentMessageCount: 0,
});

const pickLevel = (context: GenerationContext, mix: ActivityMix) =>
  context.prng.weighted(LEVELS, (level) => mix[level] ?? 0);

export const steadyActivity = (context: GenerationContext, level: ActivityLevel): GoldActivity => {
  const { prng, windowDays } = context;

  if (level === "dead") {
    return silentSince(newestAt(context, windowDays + prng.int(1, MAX_DEAD_DAYS)));
  }

  const profile = PROFILES[level];
  const daysAgo = prng.int(0, profile.maxDaysAgo(windowDays));
  const [minDays, maxDays] = profile.activeDays(windowDays);
  const activeDaysInWindow = prng.int(minDays, Math.min(maxDays, windowDays - daysAgo));

  return {
    newestMessageAtMs: newestAt(context, daysAgo),
    oldestInWindowAtMs: windowStartMs(context),
    activeDaysInWindow,
    recentMessageCount: activeDaysInWindow * prng.int(...profile.perDay),
  };
};

export const dormantActivity = (context: GenerationContext) =>
  silentSince(newestAt(context, context.windowDays + context.prng.int(1, MAX_DORMANT_DAYS)));

export const mixedActivity = (context: GenerationContext, mix: ActivityMix) =>
  steadyActivity(context, pickLevel(context, mix));

interface Burst {
  readonly startDaysAgo: number;
  readonly durationDays: number;
}

export const burstActivity = (context: GenerationContext, burst: Burst): GoldActivity => {
  const { prng, windowDays } = context;
  const newestDaysAgo = Math.max(0, burst.startDaysAgo - burst.durationDays);
  const spanInWindow = Math.max(
    0,
    Math.min(burst.startDaysAgo, windowDays - 1) - newestDaysAgo + 1,
  );
  const activeDaysInWindow =
    spanInWindow === 0 ? 0 : Math.max(1, Math.round(spanInWindow * (0.4 + prng.float() * 0.6)));
  const newestMessageAtMs = newestAt(context, newestDaysAgo);
  const burstStartMs = context.nowMs - Math.min(burst.startDaysAgo, windowDays) * DAY_MS;

  return {
    newestMessageAtMs,
    oldestInWindowAtMs: activeDaysInWindow === 0 ? null : Math.min(burstStartMs, newestMessageAtMs),
    activeDaysInWindow,
    recentMessageCount: activeDaysInWindow * prng.int(3, 25),
  };
};

export const isoDate = (context: GenerationContext, daysAgo: number) =>
  DateTime.formatIsoDateUtc(DateTime.unsafeMake(context.nowMs - daysAgo * DAY_MS));
