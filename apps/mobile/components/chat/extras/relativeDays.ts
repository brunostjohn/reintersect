import { Duration } from "effect";

export type RelativeDay =
  | { readonly kind: "today" }
  | { readonly kind: "tomorrow" }
  | { readonly kind: "day"; readonly label: string };

export const REINTERSECT_CLOSED_WINDOW = Duration.days(7);

const DAY_MS = 86_400_000;

const WEEKDAY_HORIZON_DAYS = 6;

const DAY_LOCALE = "en-US";

const WEEKDAY_FORMAT = new Intl.DateTimeFormat(DAY_LOCALE, { weekday: "long" });

const DATE_FORMAT = new Intl.DateTimeFormat(DAY_LOCALE, { month: "short", day: "numeric" });

const DATE_YEAR_FORMAT = new Intl.DateTimeFormat(DAY_LOCALE, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const localDayStart = (at: number) => {
  const date = new Date(at);

  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

const daysFrom = (now: number, at: number) =>
  Math.round((localDayStart(at) - localDayStart(now)) / DAY_MS);

const sameYear = (first: number, second: number) =>
  new Date(first).getFullYear() === new Date(second).getFullYear();

export const reintersectClosedSince = (now: number) =>
  localDayStart(now) - Duration.toMillis(REINTERSECT_CLOSED_WINDOW);

interface DayOptions {
  readonly at: number;
  readonly now: number;
}

export const calendarDayLabel = ({ at, now }: DayOptions) => {
  if (Math.abs(daysFrom(now, at)) <= WEEKDAY_HORIZON_DAYS) return WEEKDAY_FORMAT.format(at);

  return sameYear(at, now) ? DATE_FORMAT.format(at) : DATE_YEAR_FORMAT.format(at);
};

export const relativeDay = ({ at, now }: DayOptions): RelativeDay => {
  const days = daysFrom(now, at);

  if (days === 0) return { kind: "today" };
  if (days === 1) return { kind: "tomorrow" };

  return { kind: "day", label: calendarDayLabel({ at, now }) };
};
