import type { TimeFormat } from "./types.ts";
import { Duration, Match, Option, pipe } from "effect";
import { blockLocale } from "./number.ts";

export interface TimeLabelOptions {
  readonly datetime: string;
  readonly format: TimeFormat;
  readonly now: number;
  readonly hydrated: boolean;
}

export interface CalendarDayDiffOptions {
  readonly at: number;
  readonly now: number;
  readonly dateOnly: boolean;
}

interface CalendarDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

interface CalendarPair {
  readonly at: CalendarDate;
  readonly now: CalendarDate;
}

interface RelativeFormats {
  readonly auto: Intl.RelativeTimeFormat;
  readonly always: Intl.RelativeTimeFormat;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/u;

const DAY_MS = Duration.toMillis(Duration.days(1));

const HOUR_MS = Duration.toMillis(Duration.hours(1));

const MINUTE_MS = Duration.toMillis(Duration.minutes(1));

const MINUTES_PER_HOUR = 60;

const WEEK_DAYS = 7;

const MONTH_FROM_DAYS = 28;

const MONTHS_PER_YEAR = 12;

const STABLE_DATE = { year: "numeric", month: "short", day: "numeric" } as const;

const STABLE_DATETIME = { ...STABLE_DATE, hour: "numeric", minute: "2-digit" } as const;

const STABLE_FULL_DATE = {
  weekday: "long",
  year: "numeric",
  month: "long",
  day: "numeric",
} as const;

const LABEL_STYLE = {
  local: {
    date: { dateStyle: "medium" },
    datetime: { dateStyle: "medium", timeStyle: "short" },
    relative: { dateStyle: "medium", timeStyle: "short" },
    time: { timeStyle: "short" },
  },
  stable: {
    date: STABLE_DATE,
    datetime: STABLE_DATETIME,
    relative: STABLE_DATETIME,
    time: { hour: "numeric", minute: "2-digit" },
  },
} satisfies Record<string, Record<TimeFormat, Intl.DateTimeFormatOptions>>;

const TITLE_STYLE = {
  local: {
    date: { dateStyle: "full" },
    datetime: { dateStyle: "full", timeStyle: "short" },
  },
  stable: {
    date: STABLE_FULL_DATE,
    datetime: { ...STABLE_FULL_DATE, hour: "numeric", minute: "2-digit" },
  },
} satisfies Record<string, Record<"date" | "datetime", Intl.DateTimeFormatOptions>>;

const zoneOf = (dateOnly: boolean, hydrated: boolean) =>
  Match.value({ dateOnly, hydrated }).pipe(
    Match.when({ dateOnly: true }, (): Intl.DateTimeFormatOptions => ({ timeZone: "UTC" })),
    Match.when({ hydrated: true }, (): Intl.DateTimeFormatOptions => ({})),
    Match.orElse((): Intl.DateTimeFormatOptions => ({ timeZone: "UTC", timeZoneName: "short" })),
  );

const localDate = (at: number): CalendarDate => {
  const date = new Date(at);

  return { year: date.getFullYear(), month: date.getMonth(), day: date.getDate() };
};

const utcDate = (at: number): CalendarDate => {
  const date = new Date(at);

  return { year: date.getUTCFullYear(), month: date.getUTCMonth(), day: date.getUTCDate() };
};

const calendarPair = (
  { at, now, dateOnly }: CalendarDayDiffOptions,
  calendar: (at: number) => CalendarDate,
): CalendarPair => ({ at: dateOnly ? utcDate(at) : calendar(at), now: calendar(now) });

const dayNumber = ({ year, month, day }: CalendarDate) => Date.UTC(year, month, day) / DAY_MS;

const dayDiff = ({ at, now }: CalendarPair) => Math.round(dayNumber(at) - dayNumber(now));

export const calendarDayDiff = (options: CalendarDayDiffOptions) =>
  dayDiff(calendarPair(options, localDate));

const monthsBetween = (earlier: CalendarDate, later: CalendarDate) =>
  (later.year - earlier.year) * MONTHS_PER_YEAR +
  (later.month - earlier.month) -
  (later.day < earlier.day ? 1 : 0);

const relativeFormats = Option.liftThrowable(
  (): RelativeFormats => ({
    auto: new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }),
    always: new Intl.RelativeTimeFormat(undefined, { numeric: "always" }),
  }),
);

const sameDayLabel = ({ auto }: RelativeFormats, elapsed: number) => {
  const magnitude = Math.abs(elapsed);
  const direction = Math.sign(elapsed);
  const minutes = Math.round(magnitude / MINUTE_MS);

  if (magnitude < MINUTE_MS) return auto.format(0, "second");
  if (minutes < MINUTES_PER_HOUR) return auto.format(direction * minutes, "minute");

  return auto.format(direction * Math.round(magnitude / HOUR_MS), "hour");
};

const distantLabel = ({ always }: RelativeFormats, pair: CalendarPair, days: number) => {
  const distance = Math.abs(days);
  const direction = Math.sign(days);
  const weeks = Math.floor(distance / WEEK_DAYS);
  const [earlier, later] = days < 0 ? [pair.at, pair.now] : [pair.now, pair.at];
  const months = distance < MONTH_FROM_DAYS ? 0 : monthsBetween(earlier, later);

  if (distance < WEEK_DAYS) return always.format(days, "day");
  if (months < 1) return always.format(direction * weeks, "week");
  if (months < MONTHS_PER_YEAR) return always.format(direction * months, "month");

  return always.format(direction * Math.floor(months / MONTHS_PER_YEAR), "year");
};

interface RelativeLabelOptions {
  readonly formats: RelativeFormats;
  readonly pair: CalendarPair;
  readonly elapsed: number;
  readonly dateOnly: boolean;
}

const relativeLabel = ({ formats, pair, elapsed, dateOnly }: RelativeLabelOptions) => {
  const days = dayDiff(pair);

  if (days === 0 && dateOnly) return formats.auto.format(0, "day");
  if (days === 0) return sameDayLabel(formats, elapsed);
  if (Math.abs(days) === 1) return formats.auto.format(days, "day");

  return distantLabel(formats, pair, days);
};

export const timeLabel = ({ datetime, format, now, hydrated }: TimeLabelOptions) =>
  pipe(
    Option.liftPredicate(Date.parse(datetime), (at) => !Number.isNaN(at)),
    Option.map((at) => {
      const dateOnly = DATE_ONLY.test(datetime);
      const pair = calendarPair({ at, now, dateOnly }, hydrated ? localDate : utcDate);
      const shown = format === "time" && dayDiff(pair) !== 0 ? "datetime" : format;
      const locale = blockLocale(hydrated);
      const zone = zoneOf(dateOnly, hydrated);
      const styles = hydrated ? LABEL_STYLE.local : LABEL_STYLE.stable;
      const titles = hydrated ? TITLE_STYLE.local : TITLE_STYLE.stable;
      const absolute = (options: Intl.DateTimeFormatOptions) =>
        new Intl.DateTimeFormat(locale, { ...options, ...zone }).format(at);
      const relative =
        format === "relative" && hydrated ? relativeFormats() : Option.none<RelativeFormats>();
      const label = Option.match(relative, {
        onNone: () => absolute(styles[dateOnly ? "date" : shown]),
        onSome: (formats) => relativeLabel({ formats, pair, elapsed: at - now, dateOnly }),
      });

      return { label, title: absolute(titles[dateOnly ? "date" : "datetime"]) };
    }),
  );
