import { Array, Duration, Option } from "effect";

const RELATIVE_UNITS: ReadonlyArray<readonly [Intl.RelativeTimeFormatUnit, number]> = [
  ["year", Duration.toMillis(Duration.days(365))],
  ["month", Duration.toMillis(Duration.days(30))],
  ["week", Duration.toMillis(Duration.weeks(1))],
  ["day", Duration.toMillis(Duration.days(1))],
  ["hour", Duration.toMillis(Duration.hours(1))],
  ["minute", Duration.toMillis(Duration.minutes(1))],
];

const FORMATTERS = new Map<Intl.RelativeTimeFormatStyle, Intl.RelativeTimeFormat>();

const formatterFor = (style: Intl.RelativeTimeFormatStyle) => {
  const kept = FORMATTERS.get(style);

  if (kept !== undefined) return kept;

  const created = new Intl.RelativeTimeFormat("en", { numeric: "auto", style });
  FORMATTERS.set(style, created);

  return created;
};

export const relativeAge = (
  at: number,
  now: number,
  style: Intl.RelativeTimeFormatStyle = "long",
) => {
  const format = formatterFor(style);
  const elapsed = Math.max(now - at, 0);
  const unit = Array.findFirst(RELATIVE_UNITS, ([, size]) => elapsed >= size);

  return Option.match(unit, {
    onNone: () => format.format(0, "second"),
    onSome: ([name, size]) => format.format(-Math.floor(elapsed / size), name),
  });
};
