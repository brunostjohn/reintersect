import { describe, expect, it } from "vitest";
import { SPARKLINE_HEIGHT, sparklinePath, sparklinePoints } from "./sparkline.ts";

describe("sparkline", () => {
  it("maps the lowest value to the bottom and the highest to the top", () => {
    const [first, second] = sparklinePoints([0, 10]);

    expect(first?.y).toBeGreaterThan(second?.y ?? 0);
    expect(first?.x).toBeLessThan(second?.x ?? 0);
  });

  it("draws a flat series through the middle", () => {
    expect(sparklinePoints([5, 5, 5]).map(({ y }) => y)).toEqual([
      SPARKLINE_HEIGHT / 2,
      SPARKLINE_HEIGHT / 2,
      SPARKLINE_HEIGHT / 2,
    ]);
  });

  it("serialises points for an svg polyline", () => {
    expect(
      sparklinePath([
        { x: 1, y: 2.5 },
        { x: 3.25, y: 4 },
      ]),
    ).toBe("1.00,2.50 3.25,4.00");
  });
});
