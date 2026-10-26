import { describe, expect, it } from "@effect/vitest";
import { Duration } from "effect";
import { activitySummaryBudgetOf } from "./budget";

const LIMITS = { cap: 3, minInterval: Duration.minutes(10) };

describe("activitySummaryBudgetOf", () => {
  it("generates the first summary and any later one past the interval", () => {
    expect(
      activitySummaryBudgetOf({ ...LIMITS, generationCount: 0, lastSummaryAt: null, now: 0 }),
    ).toBe("generate");
    expect(
      activitySummaryBudgetOf({
        ...LIMITS,
        generationCount: 1,
        lastSummaryAt: 0,
        now: Duration.toMillis(Duration.minutes(10)),
      }),
    ).toBe("generate");
  });

  it("waits out the interval and stops at the cap", () => {
    expect(
      activitySummaryBudgetOf({ ...LIMITS, generationCount: 1, lastSummaryAt: 0, now: 60_000 }),
    ).toBe("tooSoon");
    expect(
      activitySummaryBudgetOf({ ...LIMITS, generationCount: 3, lastSummaryAt: null, now: 0 }),
    ).toBe("atCap");
  });
});
