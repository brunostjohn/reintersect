import { describe, expect, it } from "vitest";
import { recencyGroupOf, recencyGroupStart } from "./recencyGroup";

const NOW = new Date(2026, 9, 11, 15, 0).getTime();
const at = (day: number, hour = 12) => new Date(2026, 9, day, hour).getTime();

describe("recencyGroupOf", () => {
  it("puts calendar days into today, yesterday, this week and earlier", () => {
    expect(recencyGroupOf(at(11, 0), NOW)).toBe("today");
    expect(recencyGroupOf(at(10, 23), NOW)).toBe("yesterday");
    expect(recencyGroupOf(at(5, 1), NOW)).toBe("thisWeek");
    expect(recencyGroupOf(at(4, 23), NOW)).toBe("earlier");
  });
});

describe("recencyGroupStart", () => {
  it("opens a group at the proven start of the list", () => {
    expect(recencyGroupStart({ lastMessageAt: at(11) }, undefined, NOW)).toBe("today");
  });

  it("opens a group only where the loaded neighbour differs", () => {
    expect(recencyGroupStart({ lastMessageAt: at(10) }, { lastMessageAt: at(11) }, NOW)).toBe(
      "yesterday",
    );
    expect(
      recencyGroupStart({ lastMessageAt: at(11, 9) }, { lastMessageAt: at(11, 10) }, NOW),
    ).toBeUndefined();
  });

  it("renders no group label beside an unloaded neighbour", () => {
    expect(recencyGroupStart({ lastMessageAt: at(1) }, null, NOW)).toBeUndefined();
  });
});
