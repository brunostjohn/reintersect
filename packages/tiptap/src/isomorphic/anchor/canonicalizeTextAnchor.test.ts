import { describe, expect, it } from "vitest";
import { canonicalizeTextAnchor, createTextAnchor } from "#isomorphic/anchor/index.ts";

const REPEATED = "ship it. later: ship it. finally: ship it.";

describe("canonicalizeTextAnchor", () => {
  it("rebuilds a unique occurrence from the source and reports the client drift", () => {
    const text = "Card text was never here. The quick brown fox jumps.";
    const anchor = {
      exact: "brown fox",
      prefix: "GitHub card The quick ",
      suffix: " jumps",
      start: 60,
    };

    expect(canonicalizeTextAnchor({ text, anchor })).toEqual({
      _tag: "canonical",
      anchor: createTextAnchor({ text, start: 36, end: 45 }),
      drift: 24,
      resolvedBy: "unique",
    });
  });

  it("reports zero drift and keeps the anchor when the client was right", () => {
    const text = "The quick brown fox\n";
    const anchor = createTextAnchor({ text, start: 4, end: 9 });

    expect(canonicalizeTextAnchor({ text, anchor })).toEqual({
      _tag: "canonical",
      anchor,
      drift: 0,
      resolvedBy: "unique",
    });
  });

  it("keeps the occurrence the client start lands on even when context points elsewhere", () => {
    const anchor = { ...createTextAnchor({ text: REPEATED, start: 34, end: 41 }), start: 16 };

    expect(canonicalizeTextAnchor({ text: REPEATED, anchor })).toEqual({
      _tag: "canonical",
      anchor: createTextAnchor({ text: REPEATED, start: 16, end: 23 }),
      drift: 0,
      resolvedBy: "start",
    });
  });

  it("prefers the occurrence whose context matches over the one nearest the hint", () => {
    const anchor = { ...createTextAnchor({ text: REPEATED, start: 34, end: 41 }), start: 1 };

    expect(canonicalizeTextAnchor({ text: REPEATED, anchor })).toEqual({
      _tag: "canonical",
      anchor: createTextAnchor({ text: REPEATED, start: 34, end: 41 }),
      drift: 33,
      resolvedBy: "context",
    });
  });

  it("falls back to the uniquely nearest occurrence when context matches nothing", () => {
    const anchor = { exact: "ship it", prefix: "widget ", suffix: " chrome", start: 20 };

    expect(canonicalizeTextAnchor({ text: REPEATED, anchor })).toEqual({
      _tag: "canonical",
      anchor: createTextAnchor({ text: REPEATED, start: 16, end: 23 }),
      drift: 4,
      resolvedBy: "nearest",
    });
  });

  it("chooses the nearest among several occurrences that all match the context", () => {
    const text = "a X b. a X b. a X b.";
    const anchor = { exact: "X", prefix: "a ", suffix: " b", start: 8 };

    expect(canonicalizeTextAnchor({ text, anchor })).toMatchObject({
      _tag: "canonical",
      anchor: { start: 9 },
      resolvedBy: "nearest",
    });
  });

  it("is ambiguous when two occurrences are equidistant from the hint", () => {
    const anchor = { exact: "X", prefix: "", suffix: "", start: 2 };

    expect(canonicalizeTextAnchor({ text: "X a X", anchor })).toEqual({ _tag: "ambiguous" });
  });

  it("is absent when the exact text does not occur, even with a normalized match", () => {
    const anchor = { exact: "Brown Fox", prefix: "", suffix: "", start: 10 };

    expect(canonicalizeTextAnchor({ text: "The quick brown fox", anchor })).toEqual({
      _tag: "absent",
    });
  });

  it("works in UTF-16 code units past astral emoji and combining marks", () => {
    const text = "\u{1F600} café ship it";
    const anchor = { exact: "ship it", prefix: "", suffix: "", start: 0 };
    const start = text.indexOf("ship it");

    expect(canonicalizeTextAnchor({ text, anchor })).toEqual({
      _tag: "canonical",
      anchor: createTextAnchor({ text, start, end: start + "ship it".length }),
      drift: start,
      resolvedBy: "unique",
    });
  });

  it("truncates rebuilt context to the document edges", () => {
    const text = "fox";
    const anchor = { exact: "fox", prefix: "The quick brown ", suffix: " jumps", start: 16 };

    expect(canonicalizeTextAnchor({ text, anchor })).toEqual({
      _tag: "canonical",
      anchor: { exact: "fox", prefix: "", suffix: "", start: 0 },
      drift: 16,
      resolvedBy: "unique",
    });
  });
});
