import { describe, expect, it } from "vitest";
import { createTextAnchor, resolveTextAnchor } from "#isomorphic/anchor/index.ts";

describe("resolveTextAnchor", () => {
  it("keeps raw offsets right past an emoji when falling back to normalized matching", () => {
    const text = "\u{1F600} Ship It";
    const anchor = { exact: "ship it", prefix: "", suffix: "", start: 3 };

    expect(resolveTextAnchor({ text, anchor })).toEqual({ start: 3, end: 10 });
  });

  it("resolves a unique match", () => {
    const text = "The quick brown fox\n";
    const anchor = createTextAnchor({ text, start: 4, end: 9 });

    expect(resolveTextAnchor({ text, anchor })).toEqual({ start: 4, end: 9 });
  });

  it("picks the occurrence nearest to the recorded start", () => {
    const text = "ship it. later: ship it. finally: ship it.";
    const anchor = createTextAnchor({ text, start: 16, end: 23 });

    expect(resolveTextAnchor({ text, anchor })).toEqual({ start: 16, end: 23 });
    expect(resolveTextAnchor({ text, anchor: { ...anchor, start: 40 } })).toEqual({
      start: 34,
      end: 41,
    });
  });

  it("breaks equal-distance ties with context, then with the earlier occurrence", () => {
    const text = "X a X";
    const anchor = { exact: "X", prefix: "a ", suffix: "", start: 2 };

    expect(resolveTextAnchor({ text, anchor })).toEqual({ start: 4, end: 5 });
    expect(resolveTextAnchor({ text, anchor: { ...anchor, prefix: "" } })).toEqual({
      start: 0,
      end: 1,
    });
  });

  it("falls back to a whitespace and case insensitive match", () => {
    const anchor = createTextAnchor({ text: "We ship the Quick fix today", start: 12, end: 21 });
    const text = "We ship the  quick\n  FIX today";

    expect(resolveTextAnchor({ text, anchor })).toEqual({ start: 13, end: 24 });
    expect(text.slice(13, 24)).toBe("quick\n  FIX");
  });

  it("returns null when nothing matches", () => {
    const anchor = createTextAnchor({ text: "alpha beta", start: 6, end: 10 });

    expect(resolveTextAnchor({ text: "gamma delta", anchor })).toBeNull();
  });
});
