import { describe, expect, it } from "vitest";
import {
  METRIC_GAP_PX,
  METRIC_TILE_MIN_PX,
  metricColumnBreakpoints,
  metricColumns,
} from "./metrics.ts";

const WIDE = 2000;

describe("metricColumns", () => {
  it("balances rows so no row is left with an orphan", () => {
    expect(metricColumns({ count: 4, width: 400 })).toBe(2);
    expect(metricColumns({ count: 5, width: 400 })).toBe(3);
    expect(metricColumns({ count: 7, width: 680 })).toBe(4);
    expect(metricColumns({ count: 3, width: WIDE })).toBe(3);
  });

  it("never goes below one column", () => {
    expect(metricColumns({ count: 6, width: 40 })).toBe(1);
    expect(metricColumns({ count: 0, width: WIDE })).toBe(1);
  });
});

describe("metricColumnBreakpoints", () => {
  it("lists the widths where the column count changes", () => {
    expect(metricColumnBreakpoints(4)).toStrictEqual([
      { minWidth: 0, columns: 1 },
      { minWidth: 2 * (METRIC_TILE_MIN_PX + METRIC_GAP_PX) - METRIC_GAP_PX, columns: 2 },
      { minWidth: 4 * (METRIC_TILE_MIN_PX + METRIC_GAP_PX) - METRIC_GAP_PX, columns: 4 },
    ]);
  });

  it.each([1, 2, 3, 4, 5, 6])("agrees with metricColumns for %i metrics", (count) => {
    const breakpoints = metricColumnBreakpoints(count);

    for (const [position, { minWidth, columns }] of breakpoints.entries()) {
      const next = breakpoints[position + 1]?.minWidth ?? WIDE;

      expect(metricColumns({ count, width: minWidth })).toBe(columns);
      expect(metricColumns({ count, width: next - 1 })).toBe(columns);
    }
  });
});
