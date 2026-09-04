import { Array, Duration, Option, pipe } from "effect";

const SECOND = Duration.toMillis(Duration.seconds(1));
const MINUTE = Duration.toMillis(Duration.minutes(1));
const HOUR = Duration.toMillis(Duration.hours(1));
const DAY = Duration.toMillis(Duration.days(1));
const WEEK = Duration.toMillis(Duration.weeks(1));

interface RelativeTimeThreshold {
  readonly below: number;
  readonly label: (elapsed: number) => string;
}

const THRESHOLDS: ReadonlyArray<RelativeTimeThreshold> = [
  { below: 45 * SECOND, label: () => "just now" },
  { below: 90 * SECOND, label: () => "1 minute ago" },
  { below: 45 * MINUTE, label: (elapsed) => `${Math.round(elapsed / MINUTE)} minutes ago` },
  { below: 90 * MINUTE, label: () => "1 hour ago" },
  { below: 22 * HOUR, label: (elapsed) => `${Math.round(elapsed / HOUR)} hours ago` },
  { below: 36 * HOUR, label: () => "yesterday" },
  { below: 26 * DAY, label: (elapsed) => `${Math.round(elapsed / DAY)} days ago` },
];

export const formatRelativeTime = (at: number, now: number) => {
  const elapsed = Math.max(0, now - at);

  return pipe(
    Array.findFirst(THRESHOLDS, ({ below }) => elapsed < below),
    Option.map(({ label }) => label(elapsed)),
    Option.getOrElse(() => `${Math.round(elapsed / WEEK)} weeks ago`),
  );
};
