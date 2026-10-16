import type { JSONContent } from "@tiptap/core";
import { Array } from "effect";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
import { node } from "#svelte/nodes/blockUi/data/storyNodes.ts";
import { estimateTextWidth } from "./plot.ts";

const html = (...content: ReadonlyArray<JSONContent>) =>
  render(BlockUiDataStoryHarness, { props: { content } }).body.replace(/<!--[\s\S]*?-->/gu, "");

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];

const series = (name: string, values: ReadonlyArray<number>) => ({
  name,
  points: Array.map(values, (value, index) => ({ label: DAYS[index] ?? `${index}`, value })),
});

const TWO = [series("Opened", [3, 5, 2, 8, 4]), series("Closed", [1, 4, 3, 6, 5])];

const THREE = [...TWO, series("Reopened", [0, 1, 0, 2, 1])];

const matches = (body: string, pattern: RegExp) =>
  Array.map(Array.fromIterable(body.matchAll(pattern)), (match) => (match[1] ?? "").trim());

describe("Chart", () => {
  it("renders a titled figure with a legend, a plot and a Show data table", () => {
    const body = html(node("uiChart", { kind: "bar", title: "Tickets", series: TWO }));

    expect(body).toMatch(/<figure[^>]*data-type="uiChart"[^>]*data-kind="bar"/u);
    expect(body).toContain("Tickets");
    expect(body.match(/data-legend-entry/gu)).toHaveLength(2);
    expect(body).toContain("data-chart-plot");
    expect(body).toMatch(/<button[^>]*aria-expanded="false"[^>]*>\s*Show data/u);
    expect(body).toMatch(/<table[^>]*class="sr-only[^"]*"[^>]*data-chart-table/u);
    expect(body).toMatch(/<th scope="row"[^>]*>Tue<\/th>\s*<td[^>]*>5<\/td>\s*<td[^>]*>4<\/td>/u);
  });

  it("reserves a y gutter that fits the widest tick label", () => {
    const body = html(
      node("uiChart", {
        kind: "bar",
        title: "Revenue",
        format: "currency",
        currency: "USD",
        series: [series("Revenue", [18_402, 9100, 12_250, 4000, 15_900])],
      }),
    );
    const gutter = Number(body.match(/data-gutter="([^"]+)"/u)?.[1]);
    const ticks = matches(body, /data-y-tick[^>]*>([^<]*)<\/text>/gu);

    expect(ticks.length).toBeGreaterThanOrEqual(3);
    expect(gutter).toBeGreaterThanOrEqual(Math.max(...Array.map(ticks, estimateTextWidth)) + 8);
  });

  it("gives three series different dashes and markers, not just different greys", () => {
    const body = html(node("uiChart", { kind: "line", title: "Latency", series: THREE }));

    expect(matches(body, /data-dash="([^"]+)"/gu)).toEqual(["solid", "dashed", "dotted"]);
    expect(body).toContain('stroke-dasharray="6 4"');
    expect(body).toContain('stroke-dasharray="1 4"');
    for (const marker of ["circle", "square", "triangle"]) {
      expect(body).toContain(`data-marker="${marker}"`);
    }
  });

  it("fills bar series with distinct patterns", () => {
    const body = html(node("uiChart", { kind: "bar", title: "Tickets", series: THREE }));

    expect(matches(body, /<g data-series="[^"]+" data-pattern="([^"]+)"/gu)).toEqual([
      "solid",
      "hatch",
      "dots",
    ]);
    expect(body).toContain("<pattern");
  });

  it("labels line ends directly when there are three series or fewer", () => {
    const body = html(node("uiChart", { kind: "area", title: "Latency", series: TWO }));

    expect(body.match(/data-end-label=/gu)).toHaveLength(2);
  });

  it("renders an all-zero chart as one muted line with no plot box", () => {
    const body = html(
      node("uiChart", { kind: "line", title: "Errors", series: [series("Errors", [0, 0, 0])] }),
    );

    expect(body).toContain("No values yet.");
    expect(body).toContain("data-chart-empty");
    expect(body).not.toContain("data-chart-plot");
    expect(body).not.toContain("<svg");
  });

  it("merges donut slices under 2% into Other and lists every slice with its share", () => {
    const body = html(
      node("uiChart", {
        kind: "donut",
        title: "Where time went",
        series: [
          {
            name: "Hours",
            points: [
              { label: "Building", value: 500 },
              { label: "Meetings", value: 300 },
              { label: "Reviews", value: 180 },
              { label: "Support", value: 8 },
              { label: "Hiring", value: 7 },
            ],
          },
        ],
      }),
    );

    expect(body).toContain('data-slice="Other"');
    expect(body).not.toContain('data-slice="Support"');
    expect(body.match(/data-legend-entry/gu)).toHaveLength(4);
    expect(body).toMatch(/Other[\s\S]*%/u);
  });

  it("thins x ticks to fit instead of overlapping them", () => {
    const body = html(
      node("uiChart", {
        kind: "line",
        title: "Monthly revenue",
        series: [
          {
            name: "Revenue",
            points: Array.makeBy(24, (index) => ({ label: `Month ${index + 1}`, value: index })),
          },
        ],
      }),
    );

    expect(body.match(/data-x-tick/gu)?.length ?? 0).toBeLessThan(24);
  });

  it("keeps the Show data table inside its own sideways scroller with edge fades", () => {
    const body = html(node("uiChart", { kind: "line", title: "Latency", series: THREE }));
    const scroller = body.slice(body.indexOf("data-overflow-scroller"));

    expect(body.indexOf("data-overflow-scroller")).toBeGreaterThan(-1);
    expect(scroller.indexOf("data-chart-table")).toBeGreaterThan(-1);
    expect(scroller.indexOf("data-chart-table")).toBeLessThan(
      scroller.indexOf('data-edge-fade="start"'),
    );
    expect(body).toMatch(/<div class="relative w-full min-w-0" data-overflow-scroller(="")?>/u);
    expect(body).toMatch(/<section class="w-full min-w-0 overflow-auto/u);
  });
});
