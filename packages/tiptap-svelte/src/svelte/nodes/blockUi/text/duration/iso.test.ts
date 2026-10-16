import { describe, expect, it } from "vitest";
import { isoDuration } from "./iso.ts";

describe("isoDuration", () => {
  it.each([
    [0, "PT0S"],
    [500, "PT0S"],
    [252_000, "PT4M12S"],
    [7_500_000, "PT2H5M"],
    [86_400_000, "P1D"],
    [2 * 86_400_000 + 3_600_000 + 61_000, "P2DT1H1M1S"],
  ])("formats %d ms as %s", (ms, iso) => {
    expect(isoDuration(ms)).toBe(iso);
  });
});
