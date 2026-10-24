import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { renderAgentDocument } from "./index.ts";

const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });
const paragraph = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const text = (value: string): JSONContent => ({ type: "text", text: value });
const textParagraph = (value: string) => paragraph(text(value));
const words = (word: string, count: number) => Array.from({ length: count }, () => word).join(" ");

const LINEAR_CHIP: JSONContent = {
  type: "externalReference",
  attrs: {
    provider: "linear",
    identifier: "REI-123",
    url: "https://linear.app/acme/issue/REI-123",
    title: null,
  },
};

const IMAGE: JSONContent = { type: "image", attrs: { id: "img-1", title: "diagram.png" } };

const FILE: JSONContent = { type: "file", attrs: { id: "file-1", title: "spec.pdf" } };

const POLL: JSONContent = {
  type: "poll",
  attrs: {
    id: "poll-1",
    question: "Which day works?",
    options: [
      { id: "option-0", label: "Monday" },
      { id: "option-1", label: "Tuesday" },
    ],
    allowMultiple: false,
    closesAt: null,
    published: true,
  },
};

const REFERENCE_TAG =
  '<Reference kind="linear" provider="linear" identifier="REI-123" url="https://linear.app/acme/issue/REI-123" stale="true" />';
const IMAGE_TAG = '<Image assetId="img-1" title="diagram.png" />';
const FILE_TAG = '<FileDownload attachmentId="file-1" label="spec.pdf" />';
const POLL_TAG = [
  '<Poll id="poll-1" choice="single" stale="true">',
  "Which day works?",
  "- Monday",
  "- Tuesday",
  "</Poll>",
].join("\n");

const postQuote = (...content: JSONContent[]): JSONContent => ({
  type: "quote",
  attrs: {
    source: { kind: "post", id: "01JPOST" },
    anchor: { exact: "quoted", prefix: "", suffix: "", start: 0 },
  },
  content,
});

const bounded = (maxChars: number, ...content: JSONContent[]) =>
  renderAgentDocument(doc(...content), { maxChars });

describe("renderAgentDocument truncation", () => {
  it("returns the full render when the document fits", () => {
    const content = [textParagraph("short"), IMAGE];

    expect(bounded(1000, ...content)).toBe(renderAgentDocument(doc(...content)));
  });

  it("cuts at a block boundary and marks the cut", () => {
    expect(
      bounded(
        130,
        textParagraph("a".repeat(60)),
        textParagraph("b".repeat(60)),
        textParagraph("c".repeat(60)),
      ),
    ).toBe(`${"a".repeat(60)}\n\n${"b".repeat(60)}\n\n…`);
  });

  it("keeps every atom from the cut part after the marker in document order", () => {
    expect(
      bounded(
        100,
        textParagraph("a".repeat(80)),
        paragraph(text("b".repeat(40)), LINEAR_CHIP),
        IMAGE,
        postQuote(textParagraph("quoted"), FILE),
        POLL,
      ),
    ).toBe([`${"a".repeat(80)}`, "…", REFERENCE_TAG, IMAGE_TAG, FILE_TAG, POLL_TAG].join("\n\n"));
  });

  it("keeps atoms before the cut in place and never repeats them", () => {
    const rendered = bounded(
      90,
      IMAGE,
      textParagraph("a".repeat(80)),
      textParagraph("b".repeat(80)),
    );

    expect(rendered).toBe(`${IMAGE_TAG}\n\n${"a".repeat(80)}\n\n…`);
    expect(rendered.match(/<Image /g)).toHaveLength(1);
  });

  it("keeps atoms nested in dropped list items", () => {
    expect(
      bounded(85, textParagraph("a".repeat(80)), {
        type: "bulletList",
        content: [{ type: "listItem", content: [textParagraph("x"), IMAGE] }],
      }),
    ).toBe(`${"a".repeat(80)}\n\n…\n\n${IMAGE_TAG}`);
  });

  it("slices an oversized first block at a word boundary", () => {
    expect(bounded(50, textParagraph(words("word", 100)))).toBe(`${words("word", 10)}\n\n…`);
  });

  it("fills the budget when a short opening line precedes a long paragraph", () => {
    expect(bounded(60, textParagraph("Hi team,"), textParagraph(words("word", 100)))).toBe(
      `Hi team,\n\n${words("word", 10)}\n\n…`,
    );
  });

  it("moves inline atoms out of a sliced block into the tail", () => {
    expect(
      bounded(
        40,
        paragraph(text(`${words("word", 30)} `), LINEAR_CHIP, text(` ${words("more", 30)}`)),
      ),
    ).toBe(`${words("word", 8)}\n\n…\n\n${REFERENCE_TAG}`);
  });

  it("never cuts inside a tag", () => {
    expect(
      bounded(
        20,
        paragraph(
          text("ab "),
          { type: "mention", attrs: { itemType: "person", id: "01JPERSON", text: "Fabia" } },
          text(` ${words("tail", 20)}`),
        ),
      ),
    ).toBe("ab\n\n…");
  });

  it("keeps a quote closed when slicing inside it", () => {
    expect(
      bounded(80, postQuote(textParagraph(words("word", 10)), textParagraph(words("second", 20)))),
    ).toBe(`<Quote kind="post" message="01JPOST">\n${words("word", 6)}\n</Quote>\n\n…`);
  });

  it("keeps a code fence closed when slicing inside it", () => {
    const code = Array.from({ length: 50 }, () => "line").join("\n");

    expect(
      bounded(40, { type: "codeBlock", attrs: { language: null }, content: [text(code)] }),
    ).toBe(`\`\`\`\n${Array.from({ length: 6 }, () => "line").join("\n")}\n\`\`\`\n\n…`);
  });

  it("keeps atoms without a marker when only atoms overflow", () => {
    const content = [textParagraph("hi"), IMAGE, FILE];
    const rendered = bounded(10, ...content);

    expect(rendered).toBe(renderAgentDocument(doc(...content)));
    expect(rendered).not.toContain("…");
  });
});
