import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { projectAnchorText } from "@reintersect/tiptap/isomorphic";
import { normalizeQuoteLinksToSource } from "#mutations/server/quoteEmbeds";

const link = (href: string) => ({ type: "link", attrs: { href } });

const source: JSONContent = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Guide", marks: [link("https://example.com/guide")] },
        {
          type: "text",
          text: "Authored viewer link",
          marks: [link("/connect/authored/link-key")],
        },
      ],
    },
  ],
};

describe("normalizeQuoteLinksToSource", () => {
  it.each([
    "https://app.reintersect.com/connect/connection/viewer-key?message=message_1",
    "/connect/connection/viewer-key?message=message_1",
    "//app.reintersect.com/connect/connection/viewer-key#chat-message_1",
    "#chat-message_1",
    "https://example.com/unverified",
  ])("drops unknown link marks without changing text: %s", (href) => {
    const quote: JSONContent = {
      type: "blockquote",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Message", marks: [link(href), { type: "bold" }] }],
        },
      ],
    };
    const normalized = normalizeQuoteLinksToSource(quote, source);

    expect(normalized.content?.[0]?.content?.[0]?.marks).toEqual([{ type: "bold" }]);
    expect(projectAnchorText(normalized)).toBe(projectAnchorText(quote));
    expect(JSON.stringify(normalized)).not.toContain("viewer-key");
    expect(quote.content?.[0]?.content?.[0]?.marks).toHaveLength(2);
  });

  it("keeps source-authored links and unchanged document identity", () => {
    expect(normalizeQuoteLinksToSource(source, source)).toBe(source);
  });

  it("does not treat reference URLs as source-authored ordinary links", () => {
    const href = "/connect/connection/viewer-key";
    const quoted: JSONContent = { type: "text", text: "Message", marks: [link(href)] };
    const referenceSource = { type: "externalReference", attrs: { url: href } };

    expect(normalizeQuoteLinksToSource(quoted, referenceSource)).toEqual({
      ...quoted,
      marks: [],
    });
  });

  it("drops malformed link marks but preserves formatting", () => {
    const quoted: JSONContent = {
      type: "text",
      text: "Message",
      marks: [{ type: "link", attrs: { href: null } }, { type: "italic" }],
    };

    expect(normalizeQuoteLinksToSource(quoted, source).marks).toEqual([{ type: "italic" }]);
  });
});
