import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import StoryChartNode from "./StoryChartNode.svelte";

const html = (props: { chart?: unknown; sources?: unknown }) =>
  render(StoryChartNode, { props }).body.replace(/<!--[\s\S]*?-->/gu, "");

const BAR = {
  kind: "bar",
  title: "Signups per week",
  series: [
    {
      name: "Signups",
      points: [
        { label: "Mon", value: 4 },
        { label: "Tue", value: 7 },
      ],
    },
  ],
};

const SOURCES = [
  { kind: "reply", ref: "reply-1", quote: "Signups doubled" },
  { kind: "post", ref: "post-1", quote: null },
];

describe("StoryChartNode", () => {
  it("draws the chart through the Block UI chart, outside text anchors and copies", () => {
    const body = html({ chart: BAR, sources: [] });

    expect(body).toMatch(/data-story-chart="bar"/u);
    expect(body).toMatch(/<figure[^>]*data-type="uiChart"[^>]*data-kind="bar"/u);
    expect(body).toContain("Signups per week");
    expect(body).toContain("data-chart-plot");
    expect(body).toContain('data-anchor-skip=""');
    expect(body).toContain("data-rei-copy-ignore");
    expect(body).toContain('contenteditable="false"');
  });

  it("counts the chart's citations beside its title", () => {
    const body = html({ chart: BAR, sources: SOURCES });

    expect(body).toContain("data-story-chart-citations");
    expect(body).toContain("2 citations");
    expect(body).toContain("data-provenance-sources");
  });

  it("shows no citation count when the chart has no sources", () => {
    expect(html({ chart: BAR, sources: [] })).not.toContain("data-story-chart-citations");
  });

  it("keeps the chart but drops citations it can't read", () => {
    const body = html({ chart: BAR, sources: [{ kind: "rumour", ref: "" }] });

    expect(body).toMatch(/data-story-chart="bar"/u);
    expect(body).not.toContain("data-story-chart-citations");
  });

  it("shows the chart's own empty state when every value is zero", () => {
    const zeros = {
      ...BAR,
      series: [{ name: "Signups", points: [{ label: "Mon", value: 0 }] }],
    };
    const body = html({ chart: zeros, sources: [] });

    expect(body).toMatch(/data-story-chart="bar"/u);
    expect(body).toContain("data-chart-empty");
  });

  it.each([
    ["a missing chart", undefined],
    ["a null chart", null],
    ["an empty chart", {}],
    ["an unknown kind", { ...BAR, kind: "pie" }],
    [
      "a donut with two series",
      { ...BAR, kind: "donut", series: [...BAR.series, { ...BAR.series[0], name: "Other" }] },
    ],
  ])("renders nothing for %s", (_name, chart) => {
    expect(html({ chart, sources: SOURCES }).trim()).toBe("");
  });
});
