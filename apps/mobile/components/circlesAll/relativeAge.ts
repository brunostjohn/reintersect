import { m } from "@reintersect/copy/messages";
import { Array, Duration, Option } from "effect";

type AgeUnit = "year" | "month" | "week" | "day" | "hour" | "minute";

const AGE_UNITS: ReadonlyArray<readonly [AgeUnit, number]> = [
  ["year", Duration.toMillis(Duration.days(365))],
  ["month", Duration.toMillis(Duration.days(30))],
  ["week", Duration.toMillis(Duration.weeks(1))],
  ["day", Duration.toMillis(Duration.days(1))],
  ["hour", Duration.toMillis(Duration.hours(1))],
  ["minute", Duration.toMillis(Duration.minutes(1))],
];

const COMPACT: Record<AgeUnit, (inputs: { count: number }) => string> = {
  year: m.ui_timestamp_compact_years,
  month: m.ui_timestamp_compact_months,
  week: m.ui_timestamp_compact_weeks,
  day: m.ui_timestamp_compact_days,
  hour: m.ui_timestamp_compact_hours,
  minute: m.ui_timestamp_compact_minutes,
};

const PREVIOUS: Partial<Record<AgeUnit, () => string>> = {
  year: m.mobile_circles_age_last_year,
  month: m.mobile_circles_age_last_month,
  week: m.mobile_circles_age_last_week,
  day: m.mobile_circles_age_yesterday,
};

const agePhrase = (unit: AgeUnit, count: number) => {
  const previous = PREVIOUS[unit];

  if (count === 1 && previous !== undefined) return previous();

  return m.circles_event_time_ago({ time: COMPACT[unit]({ count }) });
};

export const relativeAge = (at: number, now: number) => {
  const elapsed = Math.max(now - at, 0);

  return Option.match(
    Array.findFirst(AGE_UNITS, ([, size]) => elapsed >= size),
    {
      onNone: () => m.common_time_now(),
      onSome: ([unit, size]) => agePhrase(unit, Math.floor(elapsed / size)),
    },
  );
};
