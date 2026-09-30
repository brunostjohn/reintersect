import { callRecapPath } from "@reintersect/effect/schema";
import { Either } from "effect";
import { describe, expect, it } from "vitest";
import { textParagraphNode } from "#isomorphic/contentBuilders.ts";
import { isEmptyContent } from "#isomorphic/contentHelpers.ts";
import {
  decodeQuoteAttrs,
  type QuoteCallMessageSource,
  quoteCaption,
  quoteNode,
  quoteSourceHash,
  quoteSourceLabel,
} from "./attrs";
import { isCallQuoteNode } from "./call";
import { getQuoteSources } from "./content";

const source: QuoteCallMessageSource = {
  kind: "callMessage",
  id: "message-1",
  callId: "call-1",
  postId: "post-1",
  teamSlug: "launch",
  authorName: "Ada Lovelace",
  sentAt: 1_790_000_872_000,
};

const anchor = { exact: "no launch", prefix: "So ", suffix: " yet", start: 3 };

const quote = quoteNode({ source, anchor, content: [textParagraphNode("no launch")] });

describe("call message quote source", () => {
  it("decodes as a call message quote", () => {
    expect(Either.getOrNull(decodeQuoteAttrs(quote.attrs))?.source).toEqual(source);
  });

  it("refuses a source without its call, conversation, circle, author or send time", () => {
    const refused = [
      { ...source, callId: "" },
      { ...source, postId: undefined },
      { ...source, teamSlug: "" },
      { ...source, authorName: "" },
      { ...source, sentAt: 0 },
      { ...source, sentAt: 1.5 },
    ];

    for (const candidate of refused) {
      expect(Either.isLeft(decodeQuoteAttrs({ source: candidate, anchor }))).toBe(true);
    }
  });

  it("links to the quoted message in the chat pane of the call's recap", () => {
    const recap = callRecapPath({ teamSlug: "launch", postId: "post-1", callId: "call-1" });

    expect(quoteSourceHash(source)).toBe(`${recap}?pane=chat&message=message-1`);
  });

  it("labels the link and captions the quote with the author", () => {
    expect(quoteSourceLabel(source)).toBe("Open this message in the call chat");
    expect(quoteCaption(quote.attrs)).toBe("Quoting Ada Lovelace in the call chat:");
  });

  it("is collected with the other quote sources and is not a transcript quote", () => {
    expect(getQuoteSources({ type: "doc", content: [quote] })).toEqual([source]);
    expect(isCallQuoteNode(quote)).toBe(false);
  });

  it("leaves a document empty until the person adds their own words", () => {
    expect(isEmptyContent({ type: "doc", content: [quote] })).toBe(true);
    expect(isEmptyContent({ type: "doc", content: [quote, textParagraphNode("Agreed")] })).toBe(
      false,
    );
  });
});
