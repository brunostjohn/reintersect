import { describe, expect, it } from "vitest";
import { cappedCount } from "./listCounts";

describe("filter menu counts", () => {
  it("hides empty counts and caps at the count query limit", () => {
    expect(cappedCount(undefined)).toBeUndefined();
    expect(cappedCount(0)).toBeUndefined();
    expect(cappedCount(24)).toBe("24");
    expect(cappedCount(99)).toBe("99");
    expect(cappedCount(100)).toBe("99+");
  });
});
