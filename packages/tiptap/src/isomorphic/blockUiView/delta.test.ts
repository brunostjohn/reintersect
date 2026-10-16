import type { MetricDelta } from "#isomorphic/blockUi/index.ts";
import { describe, expect, it } from "vitest";
import { deltaView } from "./delta.ts";

const view = (delta: MetricDelta) => deltaView({ delta, metric: {}, hydrated: false });

describe("deltaView", () => {
  it.each([
    { value: 5, goodWhen: "up", sentiment: "good", tone: "success", spoken: "Up 5, better" },
    { value: 5, goodWhen: "down", sentiment: "bad", tone: "danger", spoken: "Up 5, worse" },
    { value: 5, goodWhen: undefined, sentiment: "neutral", tone: "neutral", spoken: "Up 5" },
    { value: -5, goodWhen: "down", sentiment: "good", tone: "success", spoken: "Down 5, better" },
    { value: -5, goodWhen: "up", sentiment: "bad", tone: "danger", spoken: "Down 5, worse" },
    { value: -5, goodWhen: undefined, sentiment: "neutral", tone: "neutral", spoken: "Down 5" },
    { value: 0, goodWhen: "up", sentiment: "neutral", tone: "neutral", spoken: "No change" },
  ] as const)("reads $value with goodWhen $goodWhen as $sentiment", (row) => {
    expect(view({ value: row.value, goodWhen: row.goodWhen })).toMatchObject({
      sentiment: row.sentiment,
      tone: row.tone,
      spoken: row.spoken,
    });
  });

  it("derives the direction glyph and a signed text", () => {
    expect(view({ value: 12 })).toMatchObject({
      direction: "up",
      glyph: "arrow-up-right",
      text: "+12",
    });
    expect(view({ value: -12 })).toMatchObject({
      direction: "down",
      glyph: "arrow-down-right",
      text: "\u221212",
    });
    expect(view({ value: 0 })).toMatchObject({ direction: "flat", glyph: "minus", text: "0" });
  });

  it("shows a percent change as a percent and otherwise inherits the metric's format", () => {
    expect(view({ value: 0.08, percent: true })).toMatchObject({ text: "+8%", spoken: "Up 8%" });
    expect(
      deltaView({
        delta: { value: -1200, goodWhen: "up" },
        metric: { format: "currency", currency: "USD" },
        hydrated: false,
      }),
    ).toMatchObject({ text: "\u2212$1,200", spoken: "Down $1,200, worse" });
  });
});
