import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { blockGapClass } from "./blockSpacing";

const paragraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

const orderedList = (start: number): JSONContent => ({
  type: "orderedList",
  attrs: { start },
  content: [{ type: "listItem", content: [paragraph(`item ${start}`)] }],
});

describe("blockGapClass", () => {
  it("opens a heading with the web's wider gap and closes it tighter", () => {
    const before = paragraph("before");
    const heading: JSONContent = { type: "heading", attrs: { level: 2 }, content: [] };
    const after = paragraph("after");
    const doc: JSONContent = { type: "doc", content: [before, heading, after] };

    expect(blockGapClass(doc, heading)).toBe("mt-6");
    expect(blockGapClass(doc, after)).toBe("mt-3");
  });

  it("separates consecutive paragraphs but not the first block", () => {
    const first = paragraph("one");
    const second = paragraph("two");
    const doc: JSONContent = { type: "doc", content: [first, second] };

    expect(blockGapClass(doc, first)).toBeUndefined();
    expect(blockGapClass(doc, second)).toBe("mt-3");
  });

  it("gives two adjacent lists a wider gap than their items", () => {
    const first = orderedList(1);
    const second = orderedList(9);
    const doc: JSONContent = { type: "doc", content: [first, second] };

    expect(blockGapClass(doc, second)).toBe("mt-4");
  });

  it("keeps a nested list tight inside its list item", () => {
    const nested = orderedList(1);
    const item: JSONContent = { type: "listItem", content: [paragraph("parent"), nested] };

    expect(blockGapClass(item, nested)).toBe("mt-2");
  });

  it("collapses code block margins like the web", () => {
    const code: JSONContent = { type: "codeBlock", content: [{ type: "text", text: "a" }] };
    const nextCode: JSONContent = { type: "codeBlock", content: [{ type: "text", text: "b" }] };
    const after = paragraph("after");
    const doc: JSONContent = { type: "doc", content: [paragraph("before"), code, nextCode, after] };

    expect(blockGapClass(doc, code)).toBe("mt-4");
    expect(blockGapClass(doc, nextCode)).toBe("mt-4");
    expect(blockGapClass(doc, after)).toBe("mt-4");
  });

  it("collapses a heading's bottom margin into the list below", () => {
    const heading: JSONContent = { type: "heading", attrs: { level: 1 }, content: [] };
    const list = orderedList(1);
    const doc: JSONContent = { type: "doc", content: [heading, list] };

    expect(blockGapClass(doc, list)).toBe("mt-4");
  });
});
