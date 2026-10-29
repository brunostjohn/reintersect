import { describe, expect, it } from "vitest";
import {
  STORY_ACTIVITY_DAYS,
  storyActivityBars,
  storyActivityFrom,
  storyActivityPeak,
  storyActivityTickAnchor,
  storyActivityTickDays,
  storyActivityTotal,
} from "./liveActivity";

const DAY = 86_400_000;

const NOW = Date.UTC(2026, 9, 24, 15, 30);

const FROM = storyActivityFrom(NOW);

describe("storyActivityFrom", () => {
  it("starts at UTC midnight so the last bar is today", () => {
    expect(FROM % DAY).toBe(0);
    expect(FROM + (STORY_ACTIVITY_DAYS - 1) * DAY).toBe(Date.UTC(2026, 9, 24));
  });
});

describe("storyActivityBars", () => {
  it("adds up every gate's row for the same day into one bar", () => {
    const today = Date.UTC(2026, 9, 24);
    const bars = storyActivityBars({
      from: FROM,
      rows: [
        { day: today, count: 3 },
        { day: today, count: 2 },
        { day: today - DAY, count: 4 },
      ],
    });

    expect(bars).toHaveLength(STORY_ACTIVITY_DAYS);
    expect(bars.at(-1)).toStrictEqual({ day: today, count: 5 });
    expect(bars.at(-2)).toStrictEqual({ day: today - DAY, count: 4 });
    expect(storyActivityTotal(bars)).toBe(9);
    expect(storyActivityPeak(bars)).toBe(5);
  });

  it("fills quiet days with zero and ignores rows outside the window", () => {
    const bars = storyActivityBars({ from: FROM, rows: [{ day: FROM - DAY, count: 7 }] });

    expect(storyActivityTotal(bars)).toBe(0);
    expect(storyActivityPeak(bars)).toBe(0);
  });
});

describe("storyActivityTickDays", () => {
  it("labels one day a fortnight plus today so the labels fit a narrow panel", () => {
    const ticks = storyActivityTickDays(storyActivityBars({ from: FROM, rows: [] }));

    expect(ticks).toHaveLength(5);
    expect(ticks[0]).toBe(FROM);
    expect(ticks[1]).toBe(FROM + 14 * DAY);
    expect(ticks.at(-1)).toBe(Date.UTC(2026, 9, 24));
  });
});

describe("storyActivityTickAnchor", () => {
  it("pins the first and last labels inside the chart", () => {
    expect(storyActivityTickAnchor({ index: 0, count: 5 })).toBe("start");
    expect(storyActivityTickAnchor({ index: 2, count: 5 })).toBe("middle");
    expect(storyActivityTickAnchor({ index: 4, count: 5 })).toBe("end");
  });
});
