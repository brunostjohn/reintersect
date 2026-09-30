import { generateText } from "@tiptap/core";
import { generateHTML, generateJSON } from "@tiptap/html/server";
import { Either, Option } from "effect";
import { describe, expect, it } from "vitest";
import { paragraphNode, textNode, textParagraphNode } from "#isomorphic/contentBuilders.ts";
import { getBaseExtensions } from "#isomorphic/extensions.ts";
import {
  decodeQuoteAttrs,
  type QuoteCallSummarySource,
  quoteCaption,
  quoteNode,
  quoteSourceHash,
  quoteSourceLabel,
} from "./attrs";
import { isCallQuoteNode } from "./call";
import {
  callSummaryQuoteLines,
  isCallSummaryQuoteNode,
  makeCallSummaryQuoteNode,
} from "./callSummary";
import { getQuoteSources } from "./content";

const source: QuoteCallSummarySource = {
  kind: "callSummary",
  id: "call-1",
  postId: "post-1",
  teamSlug: "launch",
  target: { _tag: "item", topic: 1, item: 2 },
};

const lines = ["Northwind quoted $18 per seat.", "They want SOC 2 first."] as const;

const quote = makeCallSummaryQuoteNode({ source, lines });

const anchor = { exact: "Ship", prefix: "", suffix: "", start: 0 };

describe("makeCallSummaryQuoteNode", () => {
  it("writes one plain paragraph per line and anchors on their words", () => {
    expect(quote).toEqual(
      quoteNode({
        source,
        anchor: {
          exact: "Northwind quoted $18 per seat. They want SOC 2 first.",
          prefix: "",
          suffix: "",
          start: 0,
        },
        content: [
          textParagraphNode("Northwind quoted $18 per seat."),
          textParagraphNode("They want SOC 2 first."),
        ],
      }),
    );
  });

  it("builds attributes that decode as a call summary quote", () => {
    expect(Either.getOrNull(decodeQuoteAttrs(quote.attrs))?.source).toEqual(source);
  });

  it("clips the anchor to the longest text an anchor may hold", () => {
    const long = makeCallSummaryQuoteNode({ source, lines: ["a".repeat(2500)] });

    expect(Either.isRight(decodeQuoteAttrs(long.attrs))).toBe(true);
  });
});

describe("callSummaryQuoteLines", () => {
  it("reads the lines back from a node it built", () => {
    expect(callSummaryQuoteLines(quote)).toEqual(Option.some(lines));
  });

  it("joins split text and trims around the words", () => {
    const split = quoteNode({
      source,
      anchor,
      content: [paragraphNode([textNode(" Ship "), textNode("it now ")])],
    });

    expect(callSummaryQuoteLines(split)).toEqual(Option.some(["Ship it now"]));
  });

  it("refuses anything but non-empty paragraphs of plain text", () => {
    const refused = [
      [paragraphNode([textNode("Ship", [{ type: "bold" }])])],
      [paragraphNode([textNode("Ship"), { type: "mention", attrs: {} }])],
      [{ type: "heading", content: [textNode("Ship")] }],
      [textParagraphNode("Ship"), paragraphNode()],
      [paragraphNode([textNode("  ")])],
      [],
    ];

    for (const content of refused) {
      expect(callSummaryQuoteLines(quoteNode({ source, anchor, content }))).toEqual(Option.none());
    }
  });
});

describe("call summary quote source", () => {
  it("refuses a source without its call, conversation, circle or a readable target", () => {
    const refused = [
      { ...source, id: "" },
      { ...source, postId: "" },
      { ...source, teamSlug: undefined },
      { ...source, target: { _tag: "item", topic: -1, item: 0 } },
      { ...source, target: { _tag: "chapter" } },
    ];

    for (const candidate of refused) {
      expect(Either.isLeft(decodeQuoteAttrs({ source: candidate, anchor }))).toBe(true);
    }
  });

  it("links to the quoted item in the call's recap", () => {
    expect(quoteSourceHash(source)).toBe(
      "/circles/launch/conversation/post-1/call/call-1/summary?item=item%3A1.2",
    );
  });

  it("labels the link and captions the quote as the call summary", () => {
    expect(quoteSourceLabel(source)).toBe("Open this in the call summary");
    expect(quoteCaption(quote.attrs)).toBe("Quoting the call summary:");
  });

  it("is collected with the other quote sources and is only a summary quote", () => {
    expect(getQuoteSources({ type: "doc", content: [quote] })).toEqual([source]);
    expect(isCallSummaryQuoteNode(quote)).toBe(true);
    expect(isCallQuoteNode(quote)).toBe(false);
    expect(
      isCallSummaryQuoteNode(
        quoteNode({ source: { kind: "reply", id: "reply-1" }, anchor, content: [] }),
      ),
    ).toBe(false);
  });

  it("round-trips through HTML and renders as quoted lines", () => {
    const extensions = getBaseExtensions({ type: "posts" });
    const document = { type: "doc", content: [quote] };
    const html = generateHTML(document, extensions);

    expect(html).toContain('aria-label="Open this in the call summary"');
    expect(generateJSON(html, extensions)).toEqual(document);
    expect(generateText(document, extensions)).toBe(
      "> Quoting the call summary:\n> Northwind quoted $18 per seat.\n> They want SOC 2 first.\n",
    );
  });
});
