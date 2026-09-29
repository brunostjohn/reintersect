import { describe, expect, it } from "vitest";
import {
  bulletListNode,
  documentNode,
  headingNode,
  paragraphNode,
  textNode,
} from "#isomorphic/contentBuilders.ts";
import { mapDocumentText, splitTextAtMatches } from "./documentText";

const LINK = [{ type: "link", attrs: { href: "https://example.com/a--b" } }];

const shout = (text: string) => text.toUpperCase();

describe("mapDocumentText", () => {
  it("transforms text in every block and keeps its marks", () => {
    const document = documentNode([
      headingNode(1, [textNode("title")]),
      paragraphNode([textNode("bold", [{ type: "bold" }]), { type: "hardBreak" }]),
      bulletListNode([[textNode("item")]]),
    ]);

    expect(mapDocumentText({ document, transform: shout })).toEqual(
      documentNode([
        headingNode(1, [textNode("TITLE")]),
        paragraphNode([textNode("BOLD", [{ type: "bold" }]), { type: "hardBreak" }]),
        bulletListNode([[textNode("ITEM")]]),
      ]),
    );
  });

  it("transforms link text but never the link attrs", () => {
    const document = documentNode([paragraphNode([textNode("a--b", LINK)])]);

    expect(mapDocumentText({ document, transform: (text) => text.replaceAll("--", "-") })).toEqual(
      documentNode([paragraphNode([textNode("a-b", LINK)])]),
    );
  });

  it("leaves code spans, code blocks, and inline atoms alone", () => {
    const document = documentNode([
      paragraphNode([
        textNode("keep", [{ type: "code" }]),
        { type: "emoji", attrs: { name: "tada" } },
        { type: "mention", attrs: { id: "member-1", text: "Ada" } },
      ]),
      { type: "codeBlock", attrs: { language: null }, content: [textNode("keep")] },
    ]);

    expect(mapDocumentText({ document, transform: shout })).toEqual(document);
  });

  it("drops a text node the transform empties", () => {
    const document = documentNode([paragraphNode([textNode("gone"), textNode("stays")])]);

    expect(
      mapDocumentText({ document, transform: (text) => (text === "gone" ? "" : text) }),
    ).toEqual(documentNode([paragraphNode([textNode("stays")])]));
  });
});

describe("splitTextAtMatches", () => {
  it("interleaves text and matches and skips empty text", () => {
    expect(
      splitTextAtMatches("ab12cd3", [
        { index: 2, length: 2, value: 12 },
        { index: 6, length: 1, value: 3 },
      ]),
    ).toEqual([
      { kind: "text", text: "ab" },
      { kind: "match", value: 12 },
      { kind: "text", text: "cd" },
      { kind: "match", value: 3 },
    ]);
  });

  it("returns the whole text without matches", () => {
    expect(splitTextAtMatches("plain", [])).toEqual([{ kind: "text", text: "plain" }]);
    expect(splitTextAtMatches("", [])).toEqual([]);
  });
});
