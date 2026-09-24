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
  if (from && to) return from === to ? from : `${from} to ${to}`;

  if (from) return `From ${from}`;

  return to ? `Due ${to}` : undefined;
};

export const referenceDurationLabel = (minutes: number | null | undefined) => {
  if (minutes === null || minutes === undefined) return undefined;

  const whole = Math.round(minutes);
  if (whole < 1) return undefined;

  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  if (hours === 0) return `${rest}m`;

  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
};

export const referenceProgressLabel = (progress: number | null | undefined) =>
  progress === null || progress === undefined
    ? undefined
    : `${Math.round(Math.min(Math.max(progress, 0), 1) * 100)}% done`;
