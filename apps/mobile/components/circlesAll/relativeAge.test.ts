/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { Array, Duration } from "effect";
import { relativeAge } from "./relativeAge";

const NOW = Date.UTC(2026, 9, 13, 12);
const MINUTE = Duration.toMillis(Duration.minutes(1));
const HOUR = Duration.toMillis(Duration.hours(1));
const DAY = Duration.toMillis(Duration.days(1));

const WEB_UNITS: ReadonlyArray<readonly [Intl.RelativeTimeFormatUnit, number]> = [
  ["year", 365 * DAY],
  ["month", 30 * DAY],
  ["week", 7 * DAY],
  ["day", DAY],
  ["hour", HOUR],
  ["minute", MINUTE],
];

const webRelativeAge = (at: number, now: number) => {
  const format = new Intl.RelativeTimeFormat("en", { numeric: "auto", style: "narrow" });
  const elapsed = Math.max(now - at, 0);
  const unit = WEB_UNITS.find(([, size]) => elapsed >= size);

  return unit === undefined
    ? format.format(0, "second")
    : format.format(-Math.floor(elapsed / unit[1]), unit[0]);
};

describe("relativeAge", () => {
  it("reads like the web's narrow relative time", () => {
    expect(relativeAge(NOW - 30_000, NOW)).toBe("now");
    expect(relativeAge(NOW - 5 * MINUTE, NOW)).toBe("5m ago");
    expect(relativeAge(NOW - 3 * HOUR, NOW)).toBe("3h ago");
    expect(relativeAge(NOW - DAY, NOW)).toBe("yesterday");
    expect(relativeAge(NOW - 3 * DAY, NOW)).toBe("3d ago");
    expect(relativeAge(NOW - 7 * DAY, NOW)).toBe("last wk.");
    expect(relativeAge(NOW - 60 * DAY, NOW)).toBe("2mo ago");
    expect(relativeAge(NOW - 400 * DAY, NOW)).toBe("last yr.");
  });

  it("treats future times as now", () => {
    expect(relativeAge(NOW + HOUR, NOW)).toBe("now");
  });

  it("matches Intl.RelativeTimeFormat across every unit", () => {
    const ages = [
      0,
      MINUTE,
      59 * MINUTE,
      HOUR,
      23 * HOUR,
      DAY,
      2 * DAY,
      7 * DAY,
      20 * DAY,
      30 * DAY,
      90 * DAY,
      365 * DAY,
      800 * DAY,
    ];

    Array.forEach(ages, (age) => {
      expect(relativeAge(NOW - age, NOW)).toBe(webRelativeAge(NOW - age, NOW));
    });
  });
});
