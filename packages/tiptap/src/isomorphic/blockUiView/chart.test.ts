import type { ChartSeries } from "#isomorphic/blockUi/index.ts";
import { describe, expect, it } from "vitest";
import {
  axisTicks,
  barBandPadding,
  CHART_SERIES_IDENTITIES,
  chartDataState,
  chartRows,
  chartSeriesConfig,
  donutSlices,
  valueLabelFits,
  xAxisLayout,
  yAxisLayout,
} from "./chart.ts";

const SERIES: ReadonlyArray<ChartSeries> = [
  {
    name: "Opened",
    points: [
      { label: "Mon", value: 3 },
      { label: "Tue", value: 5 },
    ],
  },
  {
    name: "Closed",
    points: [
      { label: "Mon", value: 1 },
      { label: "Tue", value: 4 },
    ],
  },
];

const slices = (values: ReadonlyArray<number>): ReadonlyArray<ChartSeries> => [
  { name: "Share", points: values.map((value, index) => ({ label: `P${index}`, value })) },
];

const measure = (text: string) => [...text].length * 7;

describe("chart model", () => {
  it("joins series into one row per label", () => {
    expect(chartRows(SERIES)).toEqual([
      { label: "Mon", s0: 3, s1: 1 },
      { label: "Tue", s0: 5, s1: 4 },
    ]);
  });

  it("gives every series its own slot, dash, marker and bar pattern", () => {
    expect(chartSeriesConfig(SERIES)).toEqual([
      {
        key: "s0",
        label: "Opened",
        color: "var(--block-chart-1)",
        identity: CHART_SERIES_IDENTITIES[0],
      },
      {
        key: "s1",
        label: "Closed",
        color: "var(--block-chart-2)",
        identity: CHART_SERIES_IDENTITIES[1],
      },
    ]);
    expect(CHART_SERIES_IDENTITIES.map(({ dashArray }) => dashArray)).toStrictEqual([
      undefined,
      "6 4",
      "1 4",
    ]);
    expect(new Set(CHART_SERIES_IDENTITIES.map(({ marker }) => marker)).size).toBe(3);
    expect(new Set(CHART_SERIES_IDENTITIES.map(({ pattern }) => pattern)).size).toBe(3);
  });

  it("lets each platform paint the palette slots", () => {
    expect(chartSeriesConfig(SERIES, (slot) => `chart${slot}`).map(({ color }) => color)).toEqual([
      "chart1",
      "chart2",
    ]);
    expect(
      donutSlices({ series: SERIES, otherLabel: "Other", colorOf: (slot) => `chart${slot}` }).map(
        ({ color }) => color,
      ),
    ).toEqual(["chart1", "chart2"]);
  });

  it("calls an all-zero chart empty", () => {
    expect(chartDataState(slices([0, 0, 0]))).toBe("empty");
    expect(chartDataState(SERIES)).toBe("ok");
  });

  it("thins axis labels past eight points", () => {
    const labels = Array.from({ length: 24 }, (_, index) => `${index}`);

    expect(axisTicks(labels.slice(0, 8))).toBeUndefined();
    expect(axisTicks(labels)).toEqual(["0", "3", "6", "9", "12", "15", "18", "21"]);
  });

  it("caps bar thickness so a single bar never fills the plot", () => {
    expect(barBandPadding({ width: undefined, bands: 1, seriesCount: 1 })).toBe(0.4);
    expect(barBandPadding({ width: 600, bands: 1, seriesCount: 1 })).toBeCloseTo(0.95);
    expect(barBandPadding({ width: 240, bands: 24, seriesCount: 1 })).toBeCloseTo(0.3);
  });
});

describe("donutSlices", () => {
  it("shares the first series out with a share for each slice", () => {
    expect(donutSlices({ series: SERIES, otherLabel: "Other" })).toEqual([
      { label: "Mon", value: 3, share: 0.375, color: "var(--block-chart-1)" },
      { label: "Tue", value: 5, share: 0.625, color: "var(--block-chart-2)" },
    ]);
  });

  it("merges two or more slices under two percent into Other", () => {
    const merged = donutSlices({ series: slices([90, 7, 1.5, 1, 0.5]), otherLabel: "Other" });

    expect(merged.map(({ label, value }) => [label, value])).toStrictEqual([
      ["P0", 90],
      ["P1", 7],
      ["Other", 3],
    ]);
    expect(merged[2]?.share).toBeCloseTo(0.03);
  });

  it("keeps a single small slice as itself", () => {
    expect(
      donutSlices({ series: slices([99, 1]), otherLabel: "Other" }).map(({ label }) => label),
    ).toStrictEqual(["P0", "P1"]);
  });
});

describe("xAxisLayout", () => {
  it("shows every label when each fits its band", () => {
    expect(xAxisLayout({ labels: ["Mon", "Tue", "Wed"], width: 300, measure })).toMatchObject({
      stride: 1,
      band: 100,
    });
  });

  it("strides labels until every shown label fits", () => {
    const labels = Array.from({ length: 24 }, (_, index) => `Day ${index + 1}`);
    const layout = xAxisLayout({ labels, width: 300, measure });

    expect(layout.stride).toBe(4);
    expect(layout.ticks.map(({ index }) => index)).toStrictEqual([0, 4, 8, 12, 16, 20]);
    expect(layout.ticks.every(({ truncated }) => !truncated)).toBe(true);
  });

  it("cuts a label that still does not fit and keeps the full text", () => {
    const layout = xAxisLayout({
      labels: ["A very long label here", "Another long label", "Third"],
      width: 200,
      measure,
    });

    expect(layout.ticks[0]).toStrictEqual({
      index: 0,
      label: "A very long label…",
      full: "A very long label here",
      truncated: true,
    });
    expect(measure(layout.ticks[0]?.label ?? "")).toBeLessThanOrEqual(
      layout.stride * layout.band - 4,
    );
  });
});

describe("yAxisLayout", () => {
  it("picks nice ticks that include zero when the data spans it", () => {
    const layout = yAxisLayout({ values: [-3, 8], display: {}, measure, hydrated: false });

    expect(layout.ticks.map(({ value }) => value)).toStrictEqual([-5, 0, 5, 10]);
    expect(layout.ticks.map(({ label }) => label)).toStrictEqual(["\u22125", "0", "5", "10"]);
    expect([layout.min, layout.max]).toStrictEqual([-5, 10]);
  });

  it("uses between three and five ticks", () => {
    for (const values of [
      [0, 7],
      [0, 1],
      [980, 1000],
      [0.1, 0.3],
      [5, 5],
      [0, 1e300],
    ]) {
      const count = yAxisLayout({ values, display: {}, measure, hydrated: false }).ticks.length;

      expect(count).toBeGreaterThanOrEqual(3);
      expect(count).toBeLessThanOrEqual(5);
    }
  });

  it("formats ticks at axis density and sizes the gutter to the widest tick", () => {
    const layout = yAxisLayout({
      values: [1200, 18_400],
      display: { format: "currency", currency: "USD" },
      measure,
      hydrated: false,
    });

    expect(layout.ticks.map(({ label }) => label)).toStrictEqual([
      "$0",
      "$5,000",
      "$10K",
      "$15K",
      "$20K",
    ]);
    expect(layout.gutter).toBe(measure("$5,000") + 8);
  });

  it("starts at zero when asked to", () => {
    expect(
      yAxisLayout({ values: [980, 1000], display: {}, measure, hydrated: false, includeZero: true })
        .min,
    ).toBe(0);
  });
});

describe("valueLabelFits", () => {
  it("fits a label inside its band with padding", () => {
    expect(valueLabelFits({ label: "12", band: 18, measure })).toBe(true);
    expect(valueLabelFits({ label: "1,200", band: 30, measure })).toBe(false);
  });
});
