import { m } from "@reintersect/copy/messages";

const STABLE_LOCALE = "en-US";

const START_OPTIONS: Intl.DateTimeFormatOptions = {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
};

const DUE_OPTIONS: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
};

const LOCAL_START = new Intl.DateTimeFormat(undefined, START_OPTIONS);

const STABLE_START = new Intl.DateTimeFormat(STABLE_LOCALE, {
  ...START_OPTIONS,
  timeZone: "UTC",
  timeZoneName: "short",
});

const LOCAL_DUE = new Intl.DateTimeFormat(undefined, DUE_OPTIONS);

const STABLE_DUE = new Intl.DateTimeFormat(STABLE_LOCALE, DUE_OPTIONS);

export const formatRecapStart = (startedAt: number, local: boolean) =>
  (local ? LOCAL_START : STABLE_START).format(startedAt);

export const formatRecapDue = (due: string, local: boolean) =>
  (local ? LOCAL_DUE : STABLE_DUE).format(Date.parse(`${due}T00:00:00Z`));

const formatDurationMinutes = (minutes: number) => {
  if (minutes < 60) return m.calls_format_duration_minutes({ minutes });

  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;

  return rest === 0
    ? m.calls_format_duration_hours({ hours })
    : m.calls_format_duration_hours_minutes({ hours, minutes: rest });
};

export const formatRecapLength = (durationSeconds: number) =>
  durationSeconds < 60
    ? m.calls_format_length_under_a_minute()
    : formatDurationMinutes(Math.round(durationSeconds / 60));
