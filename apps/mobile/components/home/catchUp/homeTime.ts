import type { AwayWindow } from "@reintersect/effect/schema";
import { Duration } from "effect";
import { CLOCK_HOUR_OPTIONS, clockTime, isSameCalendarDay } from "@/lib/calendarTime";

const HOUR_MS = Duration.toMillis(Duration.hours(1));
const WEEK_MS = Duration.toMillis(Duration.days(6));

const WEEKDAY_TIME = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  hour: "numeric",
  minute: "2-digit",
  ...CLOCK_HOUR_OPTIONS,
});

const SHORT_DATE = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

export const homeTimeLabel = (at: number, now: number) => {
  if (isSameCalendarDay(new Date(at), new Date(now))) return clockTime(at);
  if (now - at < WEEK_MS) return WEEKDAY_TIME.format(at);

  return SHORT_DATE.format(at);
};

export const awayHoursOf = ({ startedAt, endedAt }: AwayWindow) =>
  Math.max(0, Math.round((endedAt - startedAt) / HOUR_MS));
