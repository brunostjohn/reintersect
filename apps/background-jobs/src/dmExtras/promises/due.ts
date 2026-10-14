import type { PromiseDue } from "@reintersect/chat-structuring/contract";
import { Array, DateTime, Duration, Option, pipe } from "effect";
import { PROMISE_DEFAULT_DUE_TIME, PROMISE_MAX_HORIZON } from "#dmExtras/constants";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const FALLBACK_TIME_ZONE = "UTC";

const zoned = (atMs: number, timeZone: string | null) =>
  pipe(
    Option.fromNullable(timeZone),
    Option.flatMap((zone) => DateTime.makeZoned(atMs, { timeZone: zone })),
    Option.getOrElse(() => DateTime.unsafeMakeZoned(atMs, { timeZone: FALLBACK_TIME_ZONE })),
  );

const padded = (value: number) => String(value).padStart(2, "0");

export const localStamp = (atMs: number, timeZone: string | null) => {
  const parts = DateTime.toParts(zoned(atMs, timeZone));

  return `${WEEKDAYS[parts.weekDay]} ${parts.year}-${padded(parts.month)}-${padded(parts.day)} ${padded(parts.hours)}:${padded(parts.minutes)}`;
};

const numbersOf = (value: string, separator: string) =>
  Array.map(value.split(separator), (part) => Number.parseInt(part, 10));

export interface ResolveDueOptions {
  readonly due: PromiseDue;
  readonly timeZone: string | null;
  readonly messageAtMs: number;
}

export const resolveDue = ({ due, timeZone, messageAtMs }: ResolveDueOptions) => {
  const [year, month, day] = numbersOf(due.date, "-");
  const [hours, minutes] = numbersOf(due.time ?? PROMISE_DEFAULT_DUE_TIME, ":");

  return pipe(
    DateTime.makeZoned(
      { year, month, day, hours, minutes, seconds: 0, millis: 0 },
      { timeZone: timeZone ?? FALLBACK_TIME_ZONE, adjustForTimeZone: true },
    ),
    Option.map(DateTime.toEpochMillis),
    Option.filter(
      (dueMs) =>
        dueMs > messageAtMs && dueMs - messageAtMs <= Duration.toMillis(PROMISE_MAX_HORIZON),
    ),
    Option.map((dueMs) => new Date(dueMs)),
  );
};
