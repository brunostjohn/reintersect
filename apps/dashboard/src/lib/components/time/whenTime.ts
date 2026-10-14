import type { WhenOptions, WhenTime } from "./types";
import { m } from "@reintersect/copy/messages";
import { SNOOZE_MORNING_HOUR } from "@reintersect/effect/schema";
import { parse } from "chrono-node";

const MINUTE_MS = 60_000;

const HOUR_MS = 60 * MINUTE_MS;

const DAY_MS = 24 * HOUR_MS;

const WEEK_MS = 7 * DAY_MS;

const WEEKDAY_HORIZON_DAYS = 6;

const DURATION_PATTERN =
  /^(?:back\s+)?(?:in|for)?\s*(\d{1,3}(?:\.\d+)?)\s*(m|mins?|minutes?|h|hrs?|hours?|d|days?|w|wks?|weeks?)?$/iu;

const HOUR_PATTERN = /^(?:back\s+)?(?:until|till|til|at)\s+(\d{1,2})$/iu;

const LEAD_PATTERN = /^(?:back\s+at|back|until|till|til)\s+/iu;

const WHEN_LOCALE = "en-US";

const CLOCK = new Intl.DateTimeFormat(WHEN_LOCALE, {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const WEEKDAY = new Intl.DateTimeFormat(WHEN_LOCALE, { weekday: "short" });

const DATE = new Intl.DateTimeFormat(WHEN_LOCALE, { month: "short", day: "numeric" });

const DATE_YEAR = new Intl.DateTimeFormat(WHEN_LOCALE, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const localDayStart = (at: number) => new Date(at).setHours(0, 0, 0, 0);

const daysBetween = (now: number, at: number) =>
  Math.round((localDayStart(at) - localDayStart(now)) / DAY_MS);

const unitMs = (unit = "m") => {
  const initial = unit.charAt(0).toLowerCase();

  if (initial === "h") return HOUR_MS;
  if (initial === "d") return DAY_MS;
  if (initial === "w") return WEEK_MS;

  return MINUTE_MS;
};

const durationUntil = (input: string, now: number) => {
  const match = DURATION_PATTERN.exec(input);

  if (match?.[1] === undefined) return null;

  return now + Math.round(Number(match[1]) * unitMs(match[2]));
};

const nextHour = (hour: number, now: number) => {
  const today = new Date(now).setHours(hour, 0, 0, 0);
  const candidates = hour < 12 ? [today, today + 12 * HOUR_MS] : [today];

  return candidates.find((candidate) => candidate > now) ?? today + DAY_MS;
};

const hourUntil = (input: string, now: number) => {
  const hour = Number(HOUR_PATTERN.exec(input)?.[1] ?? Number.NaN);

  return hour < 24 ? nextHour(hour, now) : null;
};

const chronoUntil = (input: string, now: number) => {
  const [result] = parse(input.replace(LEAD_PATTERN, ""), new Date(now), { forwardDate: true });

  if (result === undefined) return null;

  const at = result.start.date().getTime();
  const timeless = !result.start.isCertain("hour") && result.start.get("meridiem") === null;

  return timeless && daysBetween(now, at) !== 0
    ? new Date(at).setHours(SNOOZE_MORNING_HOUR, 0, 0, 0)
    : at;
};

export const parseWhen = (input: string, { now, maxMs }: WhenOptions): WhenTime => {
  const trimmed = input.trim();

  if (trimmed === "") return { status: "empty" };

  const untilMs =
    durationUntil(trimmed, now) ?? hourUntil(trimmed, now) ?? chronoUntil(trimmed, now);

  if (untilMs === null) return { status: "unparsed" };
  if (untilMs <= now) return { status: "past", untilMs };
  if (untilMs - now > maxMs) return { status: "tooFar", untilMs };

  return { status: "ready", untilMs };
};

const dayLabel = (untilMs: number, now: number) => {
  if (daysBetween(now, untilMs) <= WEEKDAY_HORIZON_DAYS) return WEEKDAY.format(untilMs);

  return new Date(untilMs).getFullYear() === new Date(now).getFullYear()
    ? DATE.format(untilMs)
    : DATE_YEAR.format(untilMs);
};

export const formatWhen = (untilMs: number, now: number) => {
  const time = CLOCK.format(untilMs);
  const days = daysBetween(now, untilMs);

  if (days === 0) return m.common_time_when_today({ time });
  if (days === 1) return m.common_time_when_tomorrow({ time });

  return m.common_time_when_day({ day: dayLabel(untilMs, now), time });
};
