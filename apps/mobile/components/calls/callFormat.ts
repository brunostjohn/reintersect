import { m } from "@reintersect/copy/messages";
import { Duration } from "effect";
import { CLOCK_HOUR_OPTIONS, clockTime } from "@/lib/calendarTime";

const MINUTE_MS = Duration.toMillis(Duration.minutes(1));
const DAY_MS = Duration.toMillis(Duration.days(1));
const WEEKDAY_HORIZON_DAYS = 6;

export const DEFAULT_CALL_DURATION_MINUTES = 30;

export const callDisplayTitle = (title: string | null | undefined, conversationTitle: string) =>
  title?.trim() || conversationTitle;

const localDayIndex = (ms: number) => {
  const date = new Date(ms);

  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
};

const scheduledSlot = (scheduledFor: number, nowMs: number) => {
  const time = clockTime(scheduledFor);
  const daysAway = localDayIndex(scheduledFor) - localDayIndex(nowMs);
  const day = new Intl.DateTimeFormat(
    undefined,
    daysAway > 1 && daysAway <= WEEKDAY_HORIZON_DAYS
      ? { weekday: "short" }
      : { month: "short", day: "numeric" },
  ).format(scheduledFor);

  return { time, daysAway, day };
};

export const formatScheduledFor = (scheduledFor: number, nowMs: number) => {
  const { time, daysAway, day } = scheduledSlot(scheduledFor, nowMs);

  if (daysAway === 0) return m.calls_format_scheduled_today({ time });
  if (daysAway === 1) return m.calls_format_scheduled_tomorrow({ time });

  return m.calls_format_scheduled_day({ day, time });
};

export const formatScheduledPhrase = (scheduledFor: number, nowMs: number) => {
  const { time, daysAway, day } = scheduledSlot(scheduledFor, nowMs);

  if (daysAway === 0) return m.calls_format_scheduled_for_today({ time });
  if (daysAway === 1) return m.calls_format_scheduled_for_tomorrow({ time });

  return m.calls_format_scheduled_for_day({ day, time });
};

export const formatDurationMinutes = (minutes: number) => {
  if (minutes < 60) return m.calls_format_duration_minutes({ minutes });

  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;

  return rest === 0
    ? m.calls_format_duration_hours({ hours })
    : m.calls_format_duration_hours_minutes({ hours, minutes: rest });
};

export const formatCallLength = (durationSeconds: number) =>
  durationSeconds < 60
    ? m.calls_format_length_under_a_minute()
    : formatDurationMinutes(Math.round(durationSeconds / 60));

export const formatPeople = (count: number) => m.calls_format_people({ count });

export const formatStartsIn = (scheduledFor: number, nowMs: number) => {
  const minutes = Math.ceil((scheduledFor - nowMs) / MINUTE_MS);

  return minutes <= 0
    ? m.calls_format_starts_now()
    : m.calls_format_starts_in({ duration: formatDurationMinutes(minutes) });
};

export const formatCallStart = (startedAt: number) =>
  new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    ...CLOCK_HOUR_OPTIONS,
  }).format(startedAt);
