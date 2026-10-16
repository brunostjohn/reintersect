import { metricColumnBreakpoints } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { METRIC_GRID_STEPS, metricGridClass } from "./metricGrid.ts";

const COUNTS = Array.range(1, 6);

const stepsOf = (count: number) => METRIC_GRID_STEPS[count - 1] ?? [];

describe("metric grid classes", () => {
  it("has one static step table per allowed metric count", () => {
    expect(METRIC_GRID_STEPS).toHaveLength(COUNTS.length);
  });

  it.each(COUNTS)("matches the view model breakpoints for %i metrics", (count) => {
    expect(Array.map(stepsOf(count), ({ minWidth, columns }) => ({ minWidth, columns }))).toEqual(
      metricColumnBreakpoints(count),
    );
  });

  it.each(COUNTS)("encodes every breakpoint for %i metrics in its static class", (count) => {
    for (const { minWidth, columns, className } of stepsOf(count)) {
      expect(className).toBe(
        minWidth === 0 ? `grid-cols-${columns}` : `@[${minWidth}px]/metrics:grid-cols-${columns}`,
      );
    }
  });

  it("balances rows instead of orphaning a tile", () => {
    expect(metricGridClass(4)).not.toContain("grid-cols-3");
    expect(metricGridClass(5)).toContain("@[400px]/metrics:grid-cols-3");
    expect(metricGridClass(5)).not.toContain("grid-cols-4");
  });
});
