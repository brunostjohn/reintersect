/// <reference types="jest" />

import { Option } from "effect";
import { chartSummary, donutArcs, measureAxisText } from "./plotModel";

describe("donutArcs", () => {
  it("skips empty slices and leaves separation to the surface stroke", () => {
    const arcs = donutArcs([1, 0, 1]);

    expect(Option.isNone(arcs[1])).toBe(true);
    expect(Option.getOrThrow(arcs[0]).from).toBe(0);
    expect(Option.getOrThrow(arcs[0]).to).toBeCloseTo(Math.PI);
    expect(Option.getOrThrow(arcs[2]).to).toBeCloseTo(Math.PI * 2);
  });

  it("marks a lone non-empty slice as a full ring", () => {
    const arcs = donutArcs([0, 4]);

    expect(Option.getOrThrow(arcs[1]).full).toBe(true);
  });

  it("draws nothing when every slice is empty", () => {
    expect(donutArcs([0, 0]).every(Option.isNone)).toBe(true);
  });
});

describe("measureAxisText", () => {
  it("counts code points, not UTF-16 units", () => {
    expect(measureAxisText("🙂🙂")).toBe(measureAxisText("ab"));
  });
});

describe("chartSummary", () => {
  it("reads a single series with exact values and its unit", () => {
    expect(
      chartSummary({
        title: "Deploys",
        unit: "runs",
        series: [
          {
            name: "Deploys",
            points: [
              { label: "Mon", value: 3 },
              { label: "Tue", value: 4.5 },
            ],
          },
        ],
      }),
    ).toBe("Deploys. Mon: 3 runs. Tue: 4.5 runs");
  });

  it("names each series when there are several", () => {
    expect(
      chartSummary({
        title: "Builds",
        series: [
          { name: "Passed", points: [{ label: "Mon", value: 9 }] },
          { name: "Failed", points: [{ label: "Mon", value: 1 }] },
        ],
      }),
    ).toBe("Builds. Mon: Passed 9, Failed 1");
  });

  it("formats percent charts from fractions", () => {
    expect(
      chartSummary({
        title: "Coverage",
        format: "percent",
        series: [{ name: "Coverage", points: [{ label: "Mon", value: 0.5 }] }],
      }),
    ).toBe("Coverage. Mon: 50%");
  });
});
