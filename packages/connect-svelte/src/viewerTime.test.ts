import { describe, expect, it } from "vitest";
import { stableViewerDate, viewerDay } from "./viewerTime";

describe("stableViewerDate", () => {
  it("prints the UTC calendar date in one fixed locale", () => {
    expect(stableViewerDate("2026-09-26T09:12:00.000Z")).toBe("Sep 26, 2026");
    expect(stableViewerDate("2026-09-26T23:59:00.000Z")).toBe("Sep 26, 2026");
    expect(stableViewerDate("2026-09-27T00:01:00.000Z")).toBe("Sep 27, 2026");
  });
});

describe("viewerDay", () => {
  it("prints the UTC day until the reader's own zone applies", () => {
    expect(viewerDay("2026-09-28T23:30:00.000Z", false)).toBe("September 28, 2026");
  });
});
