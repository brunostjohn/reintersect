import { m } from "@reintersect/copy/messages";

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/u;

const DAY_FORMATTER = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

const DAY_YEAR_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const referenceDate = (value: string | null | undefined) => {
  if (!value) return undefined;

  const parts = DATE_ONLY.test(value) ? value.split("-").map(Number) : undefined;
  const date = parts
    ? new Date(parts[0] ?? 0, (parts[1] ?? 1) - 1, parts[2] ?? 1)
    : new Date(value);

  return Number.isNaN(date.getTime()) ? undefined : date;
};

export const referenceDateLabel = (value: string | null | undefined, now = new Date()) => {
  const date = referenceDate(value);
  if (!date) return undefined;

  return (date.getFullYear() === now.getFullYear() ? DAY_FORMATTER : DAY_YEAR_FORMATTER).format(
    date,
  );
};

export const referenceDateRangeLabel = (
  start: string | null | undefined,
  end: string | null | undefined,
  now = new Date(),
) => {
  const from = referenceDateLabel(start, now);
  const to = referenceDateLabel(end, now);
  if (from && to) return from === to ? from : m.editor_references_date_range({ from, to });

  if (from) return m.editor_references_date_from({ from });

  return to ? m.editor_references_date_due({ to }) : undefined;
};

export const referenceDurationLabel = (minutes: number | null | undefined) => {
  if (minutes === null || minutes === undefined) return undefined;

  const whole = Math.round(minutes);
  if (whole < 1) return undefined;

  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  if (hours === 0) return m.common_time_minutes_compact({ minutes: rest });

  return rest === 0
    ? m.editor_references_duration_hours({ hours })
    : m.editor_references_duration_hours_minutes({ hours, minutes: rest });
};

export const referenceProgressLabel = (progress: number | null | undefined) =>
  progress === null || progress === undefined
    ? undefined
    : m.editor_references_progress_done({
        percent: Math.round(Math.min(Math.max(progress, 0), 1) * 100),
      });
