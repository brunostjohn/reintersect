import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { normalizeAnchorNeedle } from "#isomorphic/anchor/normalizeAnchorText.ts";
import { projectAnchorText } from "#isomorphic/anchor/projectAnchorText.ts";
import { documentNode, paragraphNode, textNode, textParagraphNode } from "../contentBuilders";
import { quoteNode } from "./attrs";
import {
  getQuoteSources,
  hasQuotedMediaNodes,
  makeVideoQuoteNode,
  mapQuoteNodes,
  quoteContentBlocks,
} from "./content";

const anchor = { exact: "Ship it", prefix: "", suffix: "", start: 0 };
const source = { kind: "post", id: "post-1" } as const;
const image: JSONContent = { type: "image", attrs: { id: "upload-1" } };
const file: JSONContent = { type: "file", attrs: { id: "upload-2" } };

const HARD_BREAK: JSONContent = { type: "hardBreak" };
const ADA_MENTION: JSONContent = {
  type: "mention",
  attrs: { id: "member-1", itemType: "person", text: "Ada" },
};

const cell = (type: string, ...content: JSONContent[]): JSONContent => ({ type, content });

const PLAN_TABLE: JSONContent = {
  type: "table",
  content: [
    {
      type: "tableRow",
      content: [
        cell("tableHeader", textParagraphNode("Owner")),
        cell("tableHeader", textParagraphNode("Status")),
      ],
    },
    {
      type: "tableRow",
      content: [
        cell("tableCell", paragraphNode([ADA_MENTION])),
        cell(
          "tableCell",
          paragraphNode([textNode("Ship", [{ type: "bold" }])]),
          textParagraphNode("today"),
        ),
      ],
    },
    {
      type: "tableRow",
      content: [cell("tableCell", paragraphNode()), cell("tableCell", textParagraphNode("Later"))],
    },
    { type: "tableRow", content: [cell("tableCell", paragraphNode())] },
  ],
};

describe("quoteContentBlocks", () => {
  it("drops nested quotes, media nodes and paragraphs left empty", () => {
    const blocks = quoteContentBlocks([
      textParagraphNode("Ship it"),
      quoteNode({ source, anchor, content: [textParagraphNode("older words")] }),
      image,
      paragraphNode([file]),
      paragraphNode(),
      {
        type: "bulletList",
        content: [{ type: "listItem", content: [paragraphNode([textNode("one"), image])] }],
      },
    ]);

    expect(blocks).toEqual([
      textParagraphNode("Ship it"),
      {
        type: "bulletList",
        content: [{ type: "listItem", content: [paragraphNode([textNode("one")])] }],
      },
    ]);
  });

  it("drops containers left without content", () => {
    const blocks = quoteContentBlocks([
      { type: "blockquote", content: [image] },
      {
        type: "bulletList",
        content: [
          { type: "listItem", content: [{ type: "blockquote", content: [file] }] },
          { type: "listItem", content: [paragraphNode([image])] },
        ],
      },
      textParagraphNode("Kept"),
    ]);

    expect(blocks).toEqual([textParagraphNode("Kept")]);
  });

  it("flattens a table into one paragraph per row with each cell paragraph on its own line", () => {
    expect(quoteContentBlocks([textParagraphNode("Plan"), PLAN_TABLE])).toEqual([
      textParagraphNode("Plan"),
      paragraphNode([textNode("Owner"), HARD_BREAK, textNode("Status")]),
      paragraphNode([
        ADA_MENTION,
        HARD_BREAK,
        textNode("Ship", [{ type: "bold" }]),
        HARD_BREAK,
        textNode("today"),
      ]),
      paragraphNode([textNode("Later")]),
    ]);
  });

  it("projects a flattened table to the same text as the cells it quotes", () => {
    const sourceText = projectAnchorText(documentNode([textParagraphNode("Plan"), PLAN_TABLE]));
    const quotedText = projectAnchorText(documentNode(quoteContentBlocks([PLAN_TABLE])));

    expect(normalizeAnchorNeedle(quotedText)).toBe(
      normalizeAnchorNeedle(sourceText.slice(sourceText.indexOf("Owner"))),
    );
  });

  it("keeps marks, mentions and hard breaks", () => {
    const paragraph = paragraphNode([
      textNode("Ship it", [{ type: "bold" }]),
      { type: "hardBreak" },
      { type: "mention", attrs: { id: "member-1", itemType: "person", text: "Ada" } },
    ]);

    expect(quoteContentBlocks([paragraph])).toEqual([paragraph]);
  });
});

describe("hasQuotedMediaNodes", () => {
  it("finds media at any depth and ignores text-only quotes", () => {
    const withImage = quoteNode({
      source,
      anchor,
      content: [{ type: "blockquote", content: [paragraphNode([textNode("a"), image])] }],
    });
    const textOnly = quoteNode({ source, anchor, content: [textParagraphNode("a")] });

    expect(hasQuotedMediaNodes(withImage)).toBe(true);
    expect(hasQuotedMediaNodes(textOnly)).toBe(false);
  });
});

describe("getQuoteSources", () => {
  it("collects decodable sources once each across documents", () => {
    const first = documentNode([
      quoteNode({ source, anchor, content: [textParagraphNode("a")] }),
      {
        type: "blockquote",
        content: [
          quoteNode({
            source: { kind: "reply", id: "reply-1" },
            anchor,
            content: [textParagraphNode("b")],
          }),
        ],
      },
    ]);
    const second = documentNode([
      quoteNode({ source, anchor, content: [textParagraphNode("c")] }),
      { type: "quote", attrs: { source: { kind: "decision", id: "x" }, anchor } },
    ]);

    expect(getQuoteSources(first, null, second, undefined)).toEqual([
      source,
      { kind: "reply", id: "reply-1" },
    ]);
  });
});

describe("makeVideoQuoteNode", () => {
  it("quotes a transcript line with the video moment as its source", () => {
    expect(
      makeVideoQuoteNode({
        assetId: "upload-1",
        timeMs: 42_000,
        label: "Demo",
        text: "The second screen loses people.",
      }),
    ).toEqual(
      quoteNode({
        source: { kind: "video", id: "upload-1", timeMs: 42_000, label: "Demo" },
        anchor: { exact: "The second screen loses people.", prefix: "", suffix: "", start: 0 },
        content: [textParagraphNode("The second screen loses people.")],
      }),
    );
  });
});

describe("mapQuoteNodes", () => {
  const quote = quoteNode({ source, anchor, content: [textParagraphNode("Ship it")] });
  const nested = { type: "blockquote", content: [quote] };
  const document = documentNode([textParagraphNode("Intro"), nested, textParagraphNode("Outro")]);

  it("replaces quote nodes at any depth and rebuilds only the changed ancestors", () => {
    const rewritten = { ...quote, attrs: { ...quote.attrs, anchor: { ...anchor, start: 7 } } };
    const mapped = mapQuoteNodes(document, () => rewritten);

    expect(mapped).not.toBe(document);
    expect(mapped.content?.[0]).toBe(document.content?.[0]);
    expect(mapped.content?.[2]).toBe(document.content?.[2]);
    expect(mapped.content?.[1]).not.toBe(nested);
    expect(mapped.content?.[1]?.content?.[0]).toBe(rewritten);
  });

  it("returns the same document when every quote maps to itself", () => {
    expect(mapQuoteNodes(document, (node) => node)).toBe(document);
  });

  it("does not descend into a quote's own content", () => {
    const seen: JSONContent[] = [];

    mapQuoteNodes(document, (node) => {
      seen.push(node);
      return node;
    });

    expect(seen).toEqual([quote]);
  });
});
