import { m } from "@reintersect/copy/messages";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const WEEKDAY_HORIZON_DAYS = 6;

export interface ScheduledLabelOptions {
  scheduledFor: number;
  nowMs: number;
  timeZone?: string;
  locale?: string;
}

const dayKey = (ms: number, timeZone?: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(ms);

const dayIndex = (ms: number, timeZone?: string) =>
  Math.round(Date.parse(`${dayKey(ms, timeZone)}T00:00:00Z`) / DAY_MS);

const scheduledSlot = ({ scheduledFor, nowMs, timeZone, locale }: ScheduledLabelOptions) => {
  const time = new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(scheduledFor);
  const daysAway = dayIndex(scheduledFor, timeZone) - dayIndex(nowMs, timeZone);
  const day = new Intl.DateTimeFormat(
    locale,
    daysAway > 1 && daysAway <= WEEKDAY_HORIZON_DAYS
      ? { timeZone, weekday: "short" }
      : { timeZone, month: "short", day: "numeric" },
  ).format(scheduledFor);

  return { time, daysAway, day };
};

export const formatScheduledFor = (options: ScheduledLabelOptions) => {
  const { time, daysAway, day } = scheduledSlot(options);

  if (daysAway === 0) return m.calls_format_scheduled_today({ time });
  if (daysAway === 1) return m.calls_format_scheduled_tomorrow({ time });

  return m.calls_format_scheduled_day({ day, time });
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

export const formatScheduledPhrase = (options: ScheduledLabelOptions) => {
  const { time, daysAway, day } = scheduledSlot(options);

  if (daysAway === 0) return m.calls_format_scheduled_for_today({ time });
  if (daysAway === 1) return m.calls_format_scheduled_for_tomorrow({ time });

  return m.calls_format_scheduled_for_day({ day, time });
};
