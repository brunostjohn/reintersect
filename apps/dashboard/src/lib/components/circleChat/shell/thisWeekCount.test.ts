import { describe, expect, it } from "vitest";
import { startOfWeek } from "$lib/components/circleChat/conversations/conversationsFilters";
import { countThisWeek } from "./thisWeekCount";

const MONDAY = new Date(2026, 9, 5).getTime();
const THURSDAY = new Date(2026, 9, 8, 15, 30).getTime();
const SUNDAY_NIGHT = new Date(2026, 9, 4, 23, 59).getTime();
const HOUR_MS = 3_600_000;

const row = (lastMessageAt: number) => ({ lastMessageAt });

describe("countThisWeek", () => {
  it("counts conversations with a message since Monday", () => {
    const since = startOfWeek(THURSDAY);

    expect(since).toBe(MONDAY);
    expect(
      countThisWeek({
        rows: [
          row(THURSDAY),
          row(MONDAY + HOUR_MS),
          row(SUNDAY_NIGHT),
          row(MONDAY - 3 * 86_400_000),
        ],
        since,
      }),
    ).toBe(2);
  });

  it("counts a message at exactly midnight on Monday", () => {
    expect(countThisWeek({ rows: [row(MONDAY), row(MONDAY - 1)], since: MONDAY })).toBe(1);
  });

  it("does not depend on the order of the rows", () => {
    expect(
      countThisWeek({ rows: [row(SUNDAY_NIGHT), row(THURSDAY), row(MONDAY)], since: MONDAY }),
    ).toBe(2);
  });

  it("is zero for a circle with no conversations", () => {
    expect(countThisWeek({ rows: [], since: MONDAY })).toBe(0);
  });

  it("is zero when the circle was quiet this week", () => {
    expect(countThisWeek({ rows: [row(SUNDAY_NIGHT)], since: MONDAY })).toBe(0);
  });
});
