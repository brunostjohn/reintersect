const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

const dayOf = (date: Date) => Math.floor(date.getTime() / DAY_MS);

export const daysBetween = (from: Date, to: Date) => dayOf(to) - dayOf(from);

export const dateLabel = (date: Date, now: Date) => {
  const label = `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;

  if (date.getUTCFullYear() === now.getUTCFullYear()) return label;

  return `${label} ${date.getUTCFullYear()}`;
};

export const parseTimestamp = (value: string | null | undefined) => {
  if (value === null || value === undefined) return null;

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const parseCalendarDate = (value: string | null | undefined) =>
  parseTimestamp(value === null || value === undefined ? null : `${value}T00:00:00.000Z`);

const pastLabel = (elapsed: number, date: Date, now: Date) => {
  if (elapsed < MINUTE_MS) return "just now";
  if (elapsed < HOUR_MS) return `${Math.floor(elapsed / MINUTE_MS)} min ago`;
  if (elapsed < DAY_MS) return `${Math.floor(elapsed / HOUR_MS)} h ago`;
  if (elapsed < 2 * DAY_MS) return "yesterday";
  if (elapsed < 7 * DAY_MS) return `${Math.floor(elapsed / DAY_MS)} days ago`;

  return `on ${dateLabel(date, now)}`;
};

const futureLabel = (remaining: number, date: Date, now: Date) => {
  if (remaining < MINUTE_MS) return "just now";
  if (remaining < HOUR_MS) return `in ${Math.floor(remaining / MINUTE_MS)} min`;
  if (remaining < DAY_MS) return `in ${Math.floor(remaining / HOUR_MS)} h`;
  if (remaining < 2 * DAY_MS) return "tomorrow";
  if (remaining < 7 * DAY_MS) return `in ${Math.floor(remaining / DAY_MS)} days`;

  return `on ${dateLabel(date, now)}`;
};

export const relativeTimeLabel = (date: Date, now: Date) => {
  const elapsed = now.getTime() - date.getTime();

  return elapsed >= 0 ? pastLabel(elapsed, date, now) : futureLabel(-elapsed, date, now);
};

export const durationLabel = (ms: number) => {
  if (ms < MINUTE_MS) return "under a minute";
  if (ms < HOUR_MS) return `${Math.floor(ms / MINUTE_MS)} min`;

  const hours = Math.floor(ms / HOUR_MS);
  const minutes = Math.floor((ms % HOUR_MS) / MINUTE_MS);
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
};
