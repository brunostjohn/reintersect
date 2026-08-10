import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import {
  DESKTOP_REGIME,
  estimateBlockHeight,
  PHONE_REGIME,
  takeBlocksWithinHeight,
} from "#isomorphic/contentHeight.ts";

const paragraph = (text: string): JSONContent => ({
  content: [{ text, type: "text" }],
  type: "paragraph",
});

const doc = (content: JSONContent[]): JSONContent => ({ content, type: "doc" });

describe("estimateBlockHeight", () => {
  it("grows a paragraph by whole lines as text exceeds the column width", () => {
    const oneLine = estimateBlockHeight(paragraph("short"), DESKTOP_REGIME, { first: true });
    const twoLines = estimateBlockHeight(paragraph("x".repeat(200)), DESKTOP_REGIME, {
      first: true,
    });

    expect(twoLines).toBeGreaterThan(oneLine);
    expect(twoLines / oneLine).toBeCloseTo(2, 0);
  });

  it("wraps sooner on a phone than on desktop for the same text", () => {
    const text = paragraph("x".repeat(200));

    expect(estimateBlockHeight(text, PHONE_REGIME, { first: true })).toBeGreaterThan(
      estimateBlockHeight(text, DESKTOP_REGIME, { first: true }),
    );
  });

  it("omits the leading gap only for the first block", () => {
    const first = estimateBlockHeight(paragraph("hi"), DESKTOP_REGIME, { first: true });
    const later = estimateBlockHeight(paragraph("hi"), DESKTOP_REGIME);

    expect(later - first).toBe(12);
  });

  it("scales a code block by line count and clamps very long ones", () => {
    const short = estimateBlockHeight(
      { content: [{ text: "a\nb\nc", type: "text" }], type: "codeBlock" },
      DESKTOP_REGIME,
    );
    const huge = estimateBlockHeight(
      { content: [{ text: "a\n".repeat(500), type: "text" }], type: "codeBlock" },
      DESKTOP_REGIME,
    );

    expect(short).toBeGreaterThan(0);
    expect(huge).toBeLessThanOrEqual(480 + 32);
  });

  it("derives image height from stored dimensions and caps it", () => {
    const wide = estimateBlockHeight(
      { attrs: { height: 675, width: 1200 }, type: "image" },
      DESKTOP_REGIME,
    );
    const tall = estimateBlockHeight(
      { attrs: { height: 4000, width: 400 }, type: "image" },
      DESKTOP_REGIME,
    );

    expect(wide).toBeGreaterThan(0);
    expect(wide).toBeLessThanOrEqual(400);
    expect(tall).toBeLessThanOrEqual(400);
  });

  it("treats mentions as inline rather than as their own block", () => {
    const withMention = estimateBlockHeight(
      {
        content: [{ attrs: { id: "m1", text: "Someone" }, type: "mention" }],
        type: "paragraph",
      },
      DESKTOP_REGIME,
      { first: true },
    );

    expect(withMention).toBeCloseTo(23.1, 1);
  });
});

describe("takeBlocksWithinHeight", () => {
  it("keeps the block that crosses the budget and drops the rest", () => {
    const content = doc([
      paragraph("one"),
      paragraph("two"),
      paragraph("three"),
      paragraph("four"),
    ]);

    const trimmed = takeBlocksWithinHeight(content, 60, DESKTOP_REGIME);

    expect(trimmed?.content?.length).toBeGreaterThan(0);
    expect(trimmed?.content?.length).toBeLessThan(4);
  });

  it("returns the original document when everything fits", () => {
    const content = doc([paragraph("one")]);

    expect(takeBlocksWithinHeight(content, 5000, DESKTOP_REGIME)).toBe(content);
  });

  it("overshoots the budget whenever it drops a block, so the clip is never short", () => {
    const documents = [
      doc([
        { content: [{ text: "x".repeat(700), type: "text" }], type: "paragraph" },
        { attrs: { height: 675, width: 1200 }, type: "image" },
        paragraph("after"),
      ]),
      doc([
        { attrs: { level: 1 }, content: [{ text: "title", type: "text" }], type: "heading" },
        paragraph("x".repeat(250)),
        paragraph("x".repeat(250)),
      ]),
      doc(Array.from({ length: 8 }, () => paragraph("x".repeat(90)))),
    ];

    for (const content of documents) {
      const trimmed = takeBlocksWithinHeight(content, 150, DESKTOP_REGIME);
      if (trimmed === content) continue;

      const height = (trimmed?.content ?? []).reduce(
        (total, block, index) =>
          total + estimateBlockHeight(block, DESKTOP_REGIME, { first: index === 0 }),
        0,
      );

      expect(height).toBeGreaterThanOrEqual(150);
    }
  });

  it("still admits a crossing block when the well would look unfinished", () => {
    const content = doc([
      paragraph("short"),
      { attrs: { height: 675, width: 1200 }, type: "image" },
    ]);

    const trimmed = takeBlocksWithinHeight(content, 150, DESKTOP_REGIME);

    expect(trimmed?.content?.map((block) => block.type)).toEqual(["paragraph", "image"]);
  });

  it("keeps at least one block even when it alone blows the budget", () => {
    const content = doc([
      { content: [{ text: "a\n".repeat(200), type: "text" }], type: "codeBlock" },
      paragraph("after"),
    ]);

    const trimmed = takeBlocksWithinHeight(content, 10, DESKTOP_REGIME);

    expect(trimmed?.content).toHaveLength(1);
  });

  it("trims more aggressively on a phone than on desktop", () => {
    const content = doc(Array.from({ length: 12 }, () => paragraph("x".repeat(120))));

    const phone = takeBlocksWithinHeight(content, 150, PHONE_REGIME)?.content?.length ?? 0;
    const desktop = takeBlocksWithinHeight(content, 150, DESKTOP_REGIME)?.content?.length ?? 0;

    expect(phone).toBeLessThanOrEqual(desktop);
  });

  it("passes through empty or missing content untouched", () => {
    expect(takeBlocksWithinHeight(null, 150)).toBeNull();
    expect(takeBlocksWithinHeight(doc([]), 150)?.content).toHaveLength(0);
  });
});
