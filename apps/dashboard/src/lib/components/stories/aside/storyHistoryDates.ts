import type { StoryHistoryPeriod } from "./types";
import { m } from "@reintersect/copy/messages";
import { Duration, Match } from "effect";

const DAY_MS = Duration.toMillis(Duration.days(1));

const WEEK_DAYS = 7;

export interface StoryHistoryClock {
  readonly now: number;
  readonly locale?: string;
}

export interface StoryHistoryPlacement {
  readonly dayKey: string;
  readonly dayLabel: string;
  readonly monthKey: number;
  readonly monthLabel: string;
}

const localDayStart = (at: number) => {
  const date = new Date(at);

  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

const daysBetween = (from: number, to: number) =>
  Math.round((localDayStart(to) - localDayStart(from)) / DAY_MS);

const sameYear = (at: number, now: number) =>
  new Date(at).getFullYear() === new Date(now).getFullYear();

const yearPart = (at: number, now: number) =>
  sameYear(at, now) ? {} : ({ year: "numeric" } as const);

export const storyHistoryPeriodStart = ({ year, month, day }: StoryHistoryPeriod) =>
  new Date(year, month - 1, day).getTime();

export const storyHistoryPeriodInstant = (period: StoryHistoryPeriod) =>
  period.level === "day"
    ? new Date(period.year, period.month - 1, period.day + 1).getTime() - 1
    : storyHistoryPeriodStart(period);

export const storyHistoryDayLabel = (at: number, { now, locale }: StoryHistoryClock) => {
  const ago = daysBetween(at, now);

  if (ago === 0) return m.stories_page_history_today();
  if (ago === 1) return m.stories_page_history_yesterday();
  if (ago > 1 && ago < WEEK_DAYS) {
    return new Intl.DateTimeFormat(locale, { weekday: "short" }).format(at);
  }

  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    ...yearPart(at, now),
  }).format(at);
};

const quarterLabel = (period: StoryHistoryPeriod, now: number) => {
  const quarter = String(Math.ceil(period.month / 3));

  return period.year === new Date(now).getFullYear()
    ? m.stories_page_history_quarter({ quarter })
    : m.stories_page_history_quarter_year({ quarter, year: String(period.year) });
};

export const storyHistoryPeriodLabel = (period: StoryHistoryPeriod, clock: StoryHistoryClock) => {
  const start = storyHistoryPeriodStart(period);

  return Match.value(period.level).pipe(
    Match.when("day", () => storyHistoryDayLabel(start, clock)),
    Match.when("month", () =>
      new Intl.DateTimeFormat(clock.locale, {
        month: "short",
        ...yearPart(start, clock.now),
      }).format(start),
    ),
    Match.when("quarter", () => quarterLabel(period, clock.now)),
    Match.when("year", () => String(period.year)),
    Match.when("years", () =>
      m.stories_page_history_years({ from: String(period.year), to: String(period.lastYear) }),
    ),
    Match.exhaustive,
  );
};

const monthKeyOf = (at: number) => {
  const date = new Date(at);

  return date.getFullYear() * 12 + date.getMonth();
};

const monthLabelOf = (at: number, { now, locale }: StoryHistoryClock) =>
  new Intl.DateTimeFormat(locale, { month: "long", ...yearPart(at, now) }).format(at);

export const storyHistoryDayPlacement = (at: number, clock: StoryHistoryClock) =>
  ({
    dayKey: `day:${localDayStart(at)}`,
    dayLabel: storyHistoryDayLabel(at, clock),
    monthKey: monthKeyOf(at),
    monthLabel: monthLabelOf(at, clock),
  }) satisfies StoryHistoryPlacement;

export const storyHistoryPeriodPlacement = (
  period: StoryHistoryPeriod,
  clock: StoryHistoryClock,
) => {
  const start = storyHistoryPeriodStart(period);

  return period.level === "day"
    ? storyHistoryDayPlacement(start, clock)
    : ({
        dayKey: `${period.level}:${period.year}:${period.month}:${period.lastYear}`,
        dayLabel: storyHistoryPeriodLabel(period, clock),
        monthKey: monthKeyOf(start),
        monthLabel: monthLabelOf(start, clock),
      } satisfies StoryHistoryPlacement);
};
