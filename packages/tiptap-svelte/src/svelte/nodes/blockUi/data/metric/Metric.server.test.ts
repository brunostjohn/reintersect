import type { JSONContent } from "@tiptap/core";
import { render } from "svelte/server";
import { describe, expect, it, vi } from "vitest";
import BlockUiDataStoryHarness from "#svelte/nodes/blockUi/data/BlockUiDataStoryHarness.svelte";
import { node } from "#svelte/nodes/blockUi/data/storyNodes.ts";

vi.mock("#svelte/nodes/blockUi/data/chart/Chart.svelte", () => ({ default: vi.fn() }));

const html = (...content: ReadonlyArray<JSONContent>) =>
  render(BlockUiDataStoryHarness, { props: { content } }).body.replace(/<!--[\s\S]*?-->/gu, "");

const metrics = (...attrs: ReadonlyArray<Record<string, unknown>>) =>
  node(
    "uiMetrics",
    {},
    attrs.map((metric) => node("uiMetric", metric)),
  );

const REVENUE = { format: "currency", currency: "USD" } as const;

describe("Metric", () => {
  it("formats a numeric value with a derived, spoken delta and a labelled trend in en-US on the server", () => {
    const delta = { value: 0.12, percent: true, goodWhen: "up" } as const;
    const body = html(
      metrics({ label: "Revenue", value: 48_200, ...REVENUE, delta, trend: [31, 34, 48] }),
    );

    expect(body).toContain(">$48,200<");
    expect(body).toContain(">+12%<");
    expect(body).toContain(">Up 12%, better<");
    expect(body).toContain('data-sentiment="good"');
    expect(body).toContain("text-tone-success");
    expect(body).toContain('data-block-glyph="arrow-up-right"');
    expect(body).toContain('aria-label="Trend from $31 to $48"');
    expect(body).toContain("<polyline");
  });

  it("keeps a compacted value's exact text in the title and for assistive tech", () => {
    const body = html(metrics({ label: "Jobs", value: 18_402_000, unit: "jobs" }));

    expect(body).toContain(">18.4M\u00A0jobs<");
    expect(body).toContain('title="18,402,000\u00A0jobs"');
    expect(body).toContain('class="sr-only">18,402,000\u00A0jobs<');
  });

  it("never clips the value: the sparkline wraps first and the value steps down by tile width", () => {
    const body = html(metrics({ label: "Signups", value: 38, trend: [4, 9, 38] }));

    expect(body).toContain("@container/metric");
    expect(body).toContain("flex-wrap");
    expect(body).toContain("@[160px]/metric:text-2xl");
    expect(body).toContain("tabular-nums");
    expect(body).not.toContain("truncate");
  });

  it("renders a neutral delta when the author does not say which way is good", () => {
    const body = html(metrics({ label: "Open incidents", value: 3, delta: { value: -1 } }));

    expect(body).toContain('data-sentiment="neutral"');
    expect(body).toContain("text-tone-neutral");
  });

  it("drops a trend that is too short and keeps the metric", () => {
    const body = html(metrics({ label: "Signups", value: 38, trend: [4] }));

    expect(body).toContain(">38<");
    expect(body).not.toContain("<polyline");
  });

  it("columns come from the count, never from auto-fit", () => {
    const body = html(
      metrics(
        { label: "One", value: 1 },
        { label: "Two", value: 2 },
        { label: "Three", value: 3 },
        { label: "Four", value: 4 },
      ),
    );

    expect(body).toContain("@container/metrics");
    expect(body).toContain("@[264px]/metrics:grid-cols-2");
    expect(body).toContain("@[536px]/metrics:grid-cols-4");
    expect(body).not.toContain("auto-fit");
  });
});
