import { Array } from "effect";

export const THIS_WEEK_COUNT_LIMIT = 100;

interface ThisWeekOptions {
  readonly rows: ReadonlyArray<{ readonly lastMessageAt: number }>;
  readonly since: number;
}

export const countThisWeek = ({ rows, since }: ThisWeekOptions) =>
  Array.countBy(rows, ({ lastMessageAt }) => lastMessageAt >= since);
