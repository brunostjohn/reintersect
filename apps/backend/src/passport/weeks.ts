import { Array, DateTime, Duration } from "effect";
import { PASSPORT_WEEK_STARTS_ON } from "./constants";

const WEEK_MILLIS = Duration.toMillis(Duration.weeks(1));

export const weekStartOf = (at: number) =>
  DateTime.unsafeMake(at).pipe(
    DateTime.startOf("week", { weekStartsOn: PASSPORT_WEEK_STARTS_ON }),
    DateTime.toEpochMillis,
  );

interface WeekStartsOptions {
  readonly startAt: number;
  readonly endAt: number;
}

export const weekStarts = ({ startAt, endAt }: WeekStartsOptions) => {
  const first = weekStartOf(startAt);
  const span = Math.max(0, Math.round((weekStartOf(endAt) - first) / WEEK_MILLIS));

  return Array.makeBy(span + 1, (index) => first + index * WEEK_MILLIS);
};
