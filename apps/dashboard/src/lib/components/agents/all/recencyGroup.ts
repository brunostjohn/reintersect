export type RecencyGroup = "today" | "yesterday" | "thisWeek" | "earlier";

interface RecencyFacts {
  readonly lastMessageAt: number;
}

const DAY_MS = 86_400_000;
const WEEK_DAYS = 7;

const startOfDay = (time: number) => {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);

  return date.getTime();
};

export const recencyGroupOf = (time: number, now: number): RecencyGroup => {
  const today = startOfDay(now);

  if (time >= today) return "today";
  if (time >= today - DAY_MS) return "yesterday";
  if (time >= today - (WEEK_DAYS - 1) * DAY_MS) return "thisWeek";

  return "earlier";
};

export const recencyGroupStart = (
  row: RecencyFacts,
  previous: RecencyFacts | null | undefined,
  now: number,
) => {
  if (previous === null) return undefined;

  const group = recencyGroupOf(row.lastMessageAt, now);

  if (previous !== undefined && recencyGroupOf(previous.lastMessageAt, now) === group) {
    return undefined;
  }

  return group;
};
