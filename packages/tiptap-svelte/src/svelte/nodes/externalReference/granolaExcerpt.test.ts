import { describe, expect, it } from "vitest";
import { granolaExcerptLines } from "./granolaExcerpt";
import { linearDescriptionDocument } from "./linearDescription";

const linesOf = (markdown: string) => granolaExcerptLines(linearDescriptionDocument(markdown));

const plain = (markdown: string) =>
  linesOf(markdown).map(({ depth, kind, marker, spans }) => ({
    depth,
    kind,
    marker,
    text: spans.map(({ text }) => text).join(""),
  }));

describe("granolaExcerptLines", () => {
  it("keeps headings, paragraphs and nested bullets apart", () => {
    expect(
      plain(
        "## Rollout\n\nWe agreed the order.\n\n- Mobile drafts\n  - Desktop follows\n- Web last",
      ),
    ).toStrictEqual([
      { depth: 0, kind: "heading", marker: undefined, text: "Rollout" },
      { depth: 0, kind: "text", marker: undefined, text: "We agreed the order." },
      { depth: 0, kind: "item", marker: "•", text: "Mobile drafts" },
      { depth: 1, kind: "item", marker: "•", text: "Desktop follows" },
      { depth: 0, kind: "item", marker: "•", text: "Web last" },
    ]);
  });

  it("numbers an ordered list and quotes a blockquote", () => {
    expect(plain("1. Sign the order\n2. Ship it\n\n> Nothing blocks us")).toStrictEqual([
      { depth: 0, kind: "item", marker: "1.", text: "Sign the order" },
      { depth: 0, kind: "item", marker: "2.", text: "Ship it" },
      { depth: 0, kind: "quote", marker: undefined, text: "Nothing blocks us" },
    ]);
  });

  it("carries the marks the summary was written with", () => {
    const [line] = linesOf("**Ship** it `now`");

    expect(line?.spans).toStrictEqual([
      { text: "Ship", bold: true, code: false, italic: false, strike: false },
      { text: " it ", bold: false, code: false, italic: false, strike: false },
      { text: "now", bold: false, code: true, italic: false, strike: false },
    ]);
  });

  it("drops the blank rows a hard break leaves behind", () => {
    expect(plain("one\n\n\n\ntwo")).toStrictEqual([
      { depth: 0, kind: "text", marker: undefined, text: "one" },
      { depth: 0, kind: "text", marker: undefined, text: "two" },
    ]);
  });

  it("stops at the line limit it was given", () => {
    const markdown = Array.from({ length: 40 }, (_, index) => `- item ${index}`).join("\n");

    expect(granolaExcerptLines(linearDescriptionDocument(markdown), 6)).toHaveLength(6);
  });
});
