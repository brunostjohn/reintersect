import { describe, expect, it } from "vitest";
import { overflowEdges } from "./overflowEdges.ts";

const metrics = {
  scrollLeft: 0,
  scrollWidth: 300,
  clientWidth: 300,
  scrollHeight: 200,
  clientHeight: 200,
};

describe("overflowEdges", () => {
  it("shows no fade when nothing overflows", () => {
    expect(overflowEdges(metrics)).toEqual({ start: false, end: false, overflowing: false });
  });

  it("fades only the end before the reader has scrolled", () => {
    expect(overflowEdges({ ...metrics, scrollWidth: 492, clientWidth: 286 })).toEqual({
      start: false,
      end: true,
      overflowing: true,
    });
  });

  it("fades both edges mid-scroll and only the start at the far end", () => {
    expect(overflowEdges({ ...metrics, scrollWidth: 600, scrollLeft: 120 })).toMatchObject({
      start: true,
      end: true,
    });
    expect(overflowEdges({ ...metrics, scrollWidth: 600, scrollLeft: 300 })).toMatchObject({
      start: true,
      end: false,
    });
  });

  it("reads right-to-left scroll offsets by magnitude", () => {
    expect(overflowEdges({ ...metrics, scrollWidth: 600, scrollLeft: -300 })).toMatchObject({
      start: true,
      end: false,
    });
  });

  it("ignores sub-pixel rounding and still counts vertical overflow for keyboard access", () => {
    expect(overflowEdges({ ...metrics, scrollWidth: 301 })).toMatchObject({ end: false });
    expect(overflowEdges({ ...metrics, scrollHeight: 757, clientHeight: 480 })).toEqual({
      start: false,
      end: false,
      overflowing: true,
    });
  });
});
