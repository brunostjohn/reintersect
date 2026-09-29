import { DateTime, Option, pipe } from "effect";

const LOCAL_MINUTE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?$/;

const ABSOLUTE_TIME = /(?:Z|[+-]\d{2}:\d{2})$/i;

const LABEL_FORMAT = {
  locale: "en-GB",
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
} as const;

const FALLBACK_TIME_ZONE = "UTC";

const twoDigits = (value: number) => String(value).padStart(2, "0");

export const memberTimeZone = (timeZone: string | null) =>
  pipe(
    Option.fromNullable(timeZone),
    Option.flatMap(DateTime.zoneMakeNamed),
    Option.getOrElse(() => DateTime.zoneUnsafeMakeNamed(FALLBACK_TIME_ZONE)),
  );

const zonedAt = (date: Date, zone: DateTime.TimeZone) =>
  DateTime.unsafeMakeZoned(date, { timeZone: zone });

export const localTimeLabel = (date: Date, zone: DateTime.TimeZone) =>
  DateTime.format(zonedAt(date, zone), LABEL_FORMAT);

export const localMinute = (date: Date, zone: DateTime.TimeZone) => {
  const parts = DateTime.toParts(zonedAt(date, zone));

  return `${parts.year}-${twoDigits(parts.month)}-${twoDigits(parts.day)}T${twoDigits(parts.hours)}:${twoDigits(parts.minutes)}`;
};

const localParts = (value: string) =>
  Option.map(
    Option.fromNullable(LOCAL_MINUTE.exec(value)),
    ([, year, month, day, hours, minutes]) => ({
      year: Number(year),
      month: Number(month),
      day: Number(day),
      hours: Number(hours),
      minutes: Number(minutes),
    }),
  );

export const parseLocalTime = (value: string, zone: DateTime.TimeZone) => {
  const trimmed = value.trim();

  if (ABSOLUTE_TIME.test(trimmed)) return Option.map(DateTime.make(trimmed), DateTime.toDateUtc);

  return pipe(
    localParts(trimmed),
    Option.flatMap((parts) =>
      Option.filter(
        DateTime.makeZoned(parts, { timeZone: zone, adjustForTimeZone: true }),
        (zoned) => {
          const { month, day } = DateTime.toParts(zoned);

          return month === parts.month && day === parts.day;
        },
      ),
    ),
    Option.map(DateTime.toDateUtc),
  );
};
