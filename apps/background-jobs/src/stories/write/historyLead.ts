import type { StoryBlockView, StoryHistoryDated } from "#stories/write/types";
import { Array, DateTime, Match, Number, Option, Order, pipe } from "effect";

export const STORY_HISTORY_LEVELS = ["day", "month", "quarter", "year"] as const;

export type StoryHistoryLevel = (typeof STORY_HISTORY_LEVELS)[number];

export interface StoryHistoryPeriod {
  readonly level: StoryHistoryLevel;
  readonly start: DateTime.Utc;
}

export const STORY_HISTORY_LEVEL_RANK = {
  day: 0,
  month: 1,
  quarter: 2,
  year: 3,
} satisfies Record<StoryHistoryLevel, number>;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const DAY_LEAD = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4}): /;

const MONTH_LEAD = /^([A-Z][a-z]{2}) (\d{4}): /;

const QUARTER_LEAD = /^Q([1-4]) (\d{4}): /;

const YEAR_LEAD = /^(\d{4}): /;

const yearOf = (at: DateTime.Utc) => DateTime.toPartsUtc(at).year;

const quarterOf = (at: DateTime.Utc) => Math.ceil(DateTime.toPartsUtc(at).month / 3);

export const historyPeriodLabel = ({ level, start }: StoryHistoryPeriod) =>
  Match.value(level).pipe(
    Match.when("day", () =>
      DateTime.formatUtc(start, {
        locale: "en-US",
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
    ),
    Match.when("month", () =>
      DateTime.formatUtc(start, { locale: "en-US", month: "short", year: "numeric" }),
    ),
    Match.when("quarter", () => `Q${quarterOf(start)} ${yearOf(start)}`),
    Match.when("year", () => `${yearOf(start)}`),
    Match.exhaustive,
  );

export const historyLead = (label: string) => `${label}: `;

const PERIOD_MONTHS = {
  day: 0,
  month: 1,
  quarter: 3,
  year: 12,
} satisfies Record<StoryHistoryLevel, number>;

export const historyPeriodEnd = ({ level, start }: StoryHistoryPeriod) =>
  level === "day"
    ? start
    : DateTime.subtract(DateTime.add(start, { months: PERIOD_MONTHS[level] }), { days: 1 });

interface PeriodFromOptions {
  readonly level: StoryHistoryLevel;
  readonly lead: string;
  readonly year: Option.Option<number>;
  readonly month: Option.Option<number>;
  readonly day: Option.Option<number>;
}

const periodFrom = ({ level, lead, year, month, day }: PeriodFromOptions) =>
  pipe(
    Option.all({ year, month, day }),
    Option.flatMap((parts) => DateTime.make(parts)),
    Option.map((start): StoryHistoryPeriod => ({ level, start })),
    Option.filter((period) => historyLead(historyPeriodLabel(period)) === lead),
  );

const monthNumber = (name: string) =>
  Option.map(
    Array.findFirstIndex(MONTHS, (month) => month === name),
    (index) => index + 1,
  );

const FIRST = Option.some(1);

const PARSERS: ReadonlyArray<(text: string) => Option.Option<StoryHistoryPeriod>> = [
  (text) =>
    Option.flatMap(Option.fromNullable(DAY_LEAD.exec(text)), ([lead, month, day, year]) =>
      periodFrom({
        level: "day",
        lead,
        year: Number.parse(year),
        month: monthNumber(month),
        day: Number.parse(day),
      }),
    ),
  (text) =>
    Option.flatMap(Option.fromNullable(MONTH_LEAD.exec(text)), ([lead, month, year]) =>
      periodFrom({
        level: "month",
        lead,
        year: Number.parse(year),
        month: monthNumber(month),
        day: FIRST,
      }),
    ),
  (text) =>
    Option.flatMap(Option.fromNullable(QUARTER_LEAD.exec(text)), ([lead, quarter, year]) =>
      periodFrom({
        level: "quarter",
        lead,
        year: Number.parse(year),
        month: Option.map(Number.parse(quarter), (index) => (index - 1) * 3 + 1),
        day: FIRST,
      }),
    ),
  (text) =>
    Option.flatMap(Option.fromNullable(YEAR_LEAD.exec(text)), ([lead, year]) =>
      periodFrom({ level: "year", lead, year: Number.parse(year), month: FIRST, day: FIRST }),
    ),
];

export const historyPeriodOf = (text: string) => Array.findFirst(PARSERS, (parse) => parse(text));

export const periodStart = (level: StoryHistoryLevel, at: DateTime.Utc) => {
  const { year, month, day } = DateTime.toPartsUtc(at);
  const firstMonth = Match.value(level).pipe(
    Match.when("day", () => month),
    Match.when("month", () => month),
    Match.when("quarter", () => (quarterOf(at) - 1) * 3 + 1),
    Match.when("year", () => 1),
    Match.exhaustive,
  );

  return DateTime.unsafeMake({ year, month: firstMonth, day: level === "day" ? day : 1 });
};

const isoDay = (at: DateTime.Utc) => DateTime.formatIsoDateUtc(at);

const levelOfRange = (at: DateTime.Utc, end: DateTime.Utc) =>
  Array.findFirst(
    STORY_HISTORY_LEVELS,
    (level) =>
      isoDay(periodStart(level, at)) === isoDay(at) &&
      isoDay(historyPeriodEnd({ level, start: at })) === isoDay(end),
  );

export const datedPeriod = ({ at, until }: StoryHistoryDated) =>
  Option.match(until, {
    onNone: (): StoryHistoryPeriod => ({ level: "day", start: at }),
    onSome: (end) =>
      Option.match(levelOfRange(at, end), {
        onNone: (): StoryHistoryPeriod => ({ level: "year", start: periodStart("year", at) }),
        onSome: (level): StoryHistoryPeriod => ({ level, start: at }),
      }),
  });

const coveringLevel = (periods: Array.NonEmptyReadonlyArray<StoryHistoryPeriod>) =>
  Array.findFirst(STORY_HISTORY_LEVELS, (level) =>
    Option.exists(
      Option.all(
        Array.map(periods, (period) =>
          Option.liftPredicate(
            isoDay(periodStart(level, period.start)),
            () => STORY_HISTORY_LEVEL_RANK[period.level] <= STORY_HISTORY_LEVEL_RANK[level],
          ),
        ),
      ),
      (starts) => Array.dedupe(starts).length === 1,
    ),
  );

export const coveringDates = (periods: Array.NonEmptyReadonlyArray<StoryHistoryPeriod>) =>
  Option.match(coveringLevel(periods), {
    onSome: (level) => {
      const start = periodStart(level, Array.headNonEmpty(periods).start);

      return {
        at: start,
        until: Option.liftPredicate(historyPeriodEnd({ level, start }), () => level !== "day"),
      };
    },
    onNone: () => {
      const starts = Array.map(periods, ({ start }) => start);
      const ends = Array.map(periods, historyPeriodEnd);

      return {
        at: periodStart("year", Array.min(starts, DateTime.Order)),
        until: Option.some(
          historyPeriodEnd({
            level: "year",
            start: periodStart("year", Array.max(ends, DateTime.Order)),
          }),
        ),
      };
    },
  });

export const blockHistoryPeriod = (block: StoryBlockView) =>
  Option.orElse(Option.map(Option.fromNullable(block.dated), datedPeriod), () =>
    Option.flatMap(Array.head(block.sentences), ({ text }) => historyPeriodOf(text)),
  );

const slotLabel = (period: StoryHistoryPeriod, level: StoryHistoryLevel) =>
  Option.liftPredicate(
    historyPeriodLabel({ level, start: period.start }),
    () => STORY_HISTORY_LEVEL_RANK[period.level] <= STORY_HISTORY_LEVEL_RANK[level],
  );

export const coveringPeriodLabel = (periods: Array.NonEmptyReadonlyArray<StoryHistoryPeriod>) =>
  Option.getOrElse(
    Array.findFirst(STORY_HISTORY_LEVELS, (level) =>
      pipe(
        Option.all(Array.map(periods, (period) => slotLabel(period, level))),
        Option.filter((labels) => Array.dedupe(labels).length === 1),
        Option.flatMap((labels) => Array.head(labels)),
      ),
    ),
    () => {
      const years = Array.map(periods, ({ start }) => yearOf(start));

      return `${Array.min(years, Order.number)} to ${Array.max(years, Order.number)}`;
    },
  );
