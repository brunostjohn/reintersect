// @vitest-environment jsdom

import type { RevealPlan, RevealState } from "./labelReveal.ts";
import { describe, expect, it } from "vitest";
import {
  AVERAGE_GLYPH_PX,
  estimatedLines,
  measuredReveal,
  REVEAL_BUCKETS,
  revealAt,
  revealPlan,
} from "./labelReveal.ts";

const widthFor = (charsPerLine: number) => charsPerLine * AVERAGE_GLYPH_PX.description;

describe("estimatedLines", () => {
  it("counts graphemes against the role's average glyph width", () => {
    expect(
      estimatedLines({ text: "x".repeat(150), role: "description", widthPx: widthFor(100) }),
    ).toBeCloseTo(1.5);
  });

  it("starts every paragraph on a new line and counts emoji as one grapheme", () => {
    const text = ["x".repeat(110), "👩‍👩‍👧‍👦".repeat(50)].join("\n");

    expect(estimatedLines({ text, role: "description", widthPx: widthFor(100) })).toBeCloseTo(3);
  });
});

describe("revealAt", () => {
  const at = (graphemes: number) =>
    revealAt({
      text: "x".repeat(graphemes),
      role: "description",
      lines: 3,
      widthPx: widthFor(100),
    });

  it("shows the toggle when the estimate is clearly over the clamp", () => {
    expect(at(370)).toBe("show");
  });

  it("drops the toggle when the estimate is clearly under the clamp", () => {
    expect(at(230)).toBe("none");
  });

  it("reserves the toggle's row in the band between", () => {
    expect(at(250)).toBe("reserve");
    expect(at(300)).toBe("reserve");
    expect(at(350)).toBe("reserve");
  });
});

describe("revealPlan", () => {
  it("plans one state per container bucket with static container classes", () => {
    const plan = revealPlan({ text: "x".repeat(240), role: "description", lines: 3 });

    expect(plan.states).toHaveLength(REVEAL_BUCKETS.length);
    expect(plan.states[0]).toBe("show");
    expect(plan.states[2]).toBe("reserve");
    expect(plan.classes).toContain("flex visible");
    expect(plan.classes).toContain("@[480px]:flex @[480px]:invisible");
    expect(plan.rendered).toBe(true);
  });

  it("renders no toggle when every bucket is clearly under", () => {
    expect(revealPlan({ text: "Short.", role: "description", lines: 3 }).rendered).toBe(false);
  });

  it("reserves the toggle's row everywhere when there is no text to estimate", () => {
    const plan = revealPlan({ text: undefined, role: "description", lines: 3 });

    expect(plan.rendered).toBe(true);
    expect(plan.states.every((state) => state === "reserve")).toBe(true);
    expect(plan.classes).toContain("flex invisible");
    expect(
      plan.classes.split(" ").filter((name) => name === "visible" || name.endsWith(":visible")),
    ).toStrictEqual([]);
  });

  it("renders no toggle without a finite clamp", () => {
    expect(
      revealPlan({ text: "x".repeat(5000), role: "body", lines: Number.POSITIVE_INFINITY })
        .rendered,
    ).toBe(false);
  });
});

describe("measuredReveal", () => {
  const planned = (states: ReadonlyArray<RevealState>): RevealPlan => ({
    states,
    classes: "",
    rendered: true,
  });

  it("reveals the toggle whenever the text is measured as clamped", () => {
    expect(measuredReveal({ clamped: true, plan: planned(["reserve"]), toggle: undefined })).toBe(
      "show",
    );
    expect(measuredReveal({ clamped: true, plan: planned(["none"]), toggle: undefined })).toBe(
      "show",
    );
  });

  it("drops the toggle when nothing is clamped and no bucket reserves its row", () => {
    expect(
      measuredReveal({ clamped: false, plan: planned(["show", "none"]), toggle: undefined }),
    ).toBe("none");
  });

  it("keeps a painted reserved row so the height never changes", () => {
    const toggle = document.createElement("button");

    toggle.style.visibility = "hidden";
    document.body.append(toggle);

    expect(measuredReveal({ clamped: false, plan: planned(["reserve"]), toggle })).toBe("reserve");

    toggle.remove();
  });
});
