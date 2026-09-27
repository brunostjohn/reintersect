import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { documentNode, paragraphNode, textNode, textParagraphNode } from "../contentBuilders";
import { quoteNode } from "./attrs";
import {
  getQuoteSources,
  hasQuotedMediaNodes,
  makeVideoQuoteNode,
  quoteContentBlocks,
} from "./content";

const anchor = { exact: "Ship it", prefix: "", suffix: "", start: 0 };
const source = { kind: "post", id: "post-1" } as const;
const image: JSONContent = { type: "image", attrs: { id: "upload-1" } };
const file: JSONContent = { type: "file", attrs: { id: "upload-2" } };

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

    expect(blocks).toEqual([
      {
        type: "bulletList",
        content: [{ type: "listItem", content: [paragraphNode()] }],
      },
      textParagraphNode("Kept"),
    ]);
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
