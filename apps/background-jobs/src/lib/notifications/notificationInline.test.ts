import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { inlineNotificationNodes, truncateInline } from "./notificationInline";

const CUSTOM_EMOJI: JSONContent = { type: "customEmoji", attrs: { id: "emoji-1", name: "party" } };
const MENTION: JSONContent = {
  type: "mention",
  attrs: { itemType: "person", id: "member-1", text: "Fabia", emoji: null, contextLabel: null },
};

const doc = (...paragraphs: JSONContent[][]): JSONContent => ({
  type: "doc",
  content: paragraphs.map((content) => ({ type: "paragraph", content })),
});

const cell = (...paragraphs: JSONContent[][]): JSONContent => ({
  type: "tableCell",
  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null },
  content: paragraphs.map((content) => ({ type: "paragraph", content })),
});

const row = (...cells: JSONContent[]): JSONContent => ({ type: "tableRow", content: cells });

const tableDocument: JSONContent = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Intro" }] },
    {
      type: "table",
      content: [
        row(cell([{ type: "text", text: "Owner" }]), cell([{ type: "text", text: "Status" }])),
        row(
          cell([MENTION, { type: "hardBreak" }, { type: "text", text: "lead" }]),
          cell([{ type: "text", text: "Ready" }], [{ type: "text", text: "today" }]),
        ),
        row(cell([]), cell([{ type: "text", text: "Blocked" }])),
      ],
    },
    { type: "paragraph", content: [{ type: "text", text: "Outro" }] },
  ],
};

describe("inlineNotificationNodes", () => {
  it("strips every mark and keeps inline atoms with their attrs", () => {
    const nodes = inlineNotificationNodes(
      doc([
        {
          type: "text",
          text: "Read ",
          marks: [{ type: "bold" }],
        },
        {
          type: "text",
          text: "the docs",
          marks: [{ type: "link", attrs: { href: "https://example.test" } }],
        },
        { type: "text", text: " " },
        { ...CUSTOM_EMOJI, marks: [{ type: "italic" }] },
        { type: "text", text: " " },
        MENTION,
      ]),
      { lineBreaks: "collapse" },
    );

    expect(nodes).toStrictEqual([
      { type: "text", text: "Read the docs " },
      CUSTOM_EMOJI,
      { type: "text", text: " " },
      MENTION,
    ]);
  });

  it("collapses hard breaks and block boundaries into single spaces", () => {
    const nodes = inlineNotificationNodes(
      doc(
        [{ type: "text", text: "First" }, { type: "hardBreak" }, { type: "text", text: "line" }],
        [{ type: "text", text: "Second" }],
      ),
      { lineBreaks: "collapse" },
    );

    expect(nodes).toStrictEqual([{ type: "text", text: "First line Second" }]);
  });

  it("preserves hard breaks and block boundaries as single hard breaks", () => {
    const nodes = inlineNotificationNodes(
      doc(
        [{ type: "text", text: "First " }, { type: "hardBreak" }, { type: "hardBreak" }],
        [],
        [{ type: "text", text: " Second" }],
      ),
      { lineBreaks: "preserve" },
    );

    expect(nodes).toStrictEqual([
      { type: "text", text: "First" },
      { type: "hardBreak" },
      { type: "text", text: "Second" },
    ]);
  });

  it("drops block atoms and keeps the text of code blocks", () => {
    const nodes = inlineNotificationNodes(
      {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Look" }] },
          { type: "image", attrs: { id: "image-1", title: "Diagram" } },
          { type: "file", attrs: { id: "file-1", title: "Spec" } },
          { type: "codeBlock", content: [{ type: "text", text: "const a = 1;" }] },
        ],
      },
      { lineBreaks: "collapse" },
    );

    expect(nodes).toStrictEqual([{ type: "text", text: "Look const a = 1;" }]);
  });

  it("reads a voice memo as its duration instead of dropping it", () => {
    const nodes = inlineNotificationNodes(
      {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Listen" }] },
          {
            type: "voiceMemo",
            attrs: {
              id: "upload-1",
              durationMs: 102_000,
              peaks: [],
              mimeType: "audio/webm",
              size: 1,
            },
          },
          { type: "voiceMemo", attrs: { id: "broken" } },
        ],
      },
      { lineBreaks: "collapse" },
    );

    expect(nodes).toStrictEqual([{ type: "text", text: "Listen Voice memo (1:42)" }]);
  });

  it("puts each table row on its own line with cells joined by pipes", () => {
    expect(inlineNotificationNodes(tableDocument, { lineBreaks: "preserve" })).toStrictEqual([
      { type: "text", text: "Intro" },
      { type: "hardBreak" },
      { type: "text", text: "Owner | Status" },
      { type: "hardBreak" },
      MENTION,
      { type: "text", text: " lead | Ready today" },
      { type: "hardBreak" },
      { type: "text", text: "| Blocked" },
      { type: "hardBreak" },
      { type: "text", text: "Outro" },
    ]);
  });

  it("keeps the cell separators when line breaks collapse", () => {
    expect(inlineNotificationNodes(tableDocument, { lineBreaks: "collapse" })).toStrictEqual([
      { type: "text", text: "Intro Owner | Status " },
      MENTION,
      { type: "text", text: " lead | Ready today | Blocked Outro" },
    ]);
  });

  it("merges whitespace runs and trims the result", () => {
    const nodes = inlineNotificationNodes(doc([{ type: "text", text: "  Hello \n\t  Fabia   " }]), {
      lineBreaks: "collapse",
    });

    expect(nodes).toStrictEqual([{ type: "text", text: "Hello Fabia" }]);
  });
});

describe("truncateInline", () => {
  it("splits a text node at the limit and appends an ellipsis", () => {
    expect(truncateInline([{ type: "text", text: "Hello world" }], 5)).toStrictEqual([
      { type: "text", text: "Hello…" },
    ]);
  });

  it("counts atoms as a single character", () => {
    expect(
      truncateInline(
        [CUSTOM_EMOJI, { type: "text", text: "ab" }, MENTION, { type: "text", text: "cd" }],
        4,
      ),
    ).toStrictEqual([
      CUSTOM_EMOJI,
      { type: "text", text: "ab" },
      MENTION,
      { type: "text", text: "…" },
    ]);
  });

  it("counts and cuts by grapheme so a ZWJ sequence at the limit stays whole", () => {
    const family = "👨‍👩‍👧‍👦";

    expect(truncateInline([{ type: "text", text: `ab${family}${family}cd` }], 3)).toStrictEqual([
      { type: "text", text: `ab${family}…` },
    ]);
    expect(truncateInline([{ type: "text", text: `ab${family}` }], 3)).toStrictEqual([
      { type: "text", text: `ab${family}` },
    ]);
  });

  it("counts code points rather than UTF-16 units", () => {
    expect(truncateInline([{ type: "text", text: "🎉🎉🎉" }], 2)).toStrictEqual([
      { type: "text", text: "🎉🎉…" },
    ]);
  });

  it("leaves content within the limit untouched", () => {
    const nodes = [{ type: "text", text: "Hello" }, CUSTOM_EMOJI];

    expect(truncateInline(nodes, 6)).toStrictEqual(nodes);
  });
});
