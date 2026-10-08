import type { EnrichedHtmlEncodeError } from "#errors/enrichedHtml.ts";
import { Either } from "effect";
import { describe, expect, it } from "vitest";
import { contentToEnrichedHtml } from "./contentToEnrichedHtml";
import {
  blockquote,
  bulletList,
  codeBlock,
  doc,
  emoji,
  heading,
  linked,
  listItem,
  mention,
  orderedList,
  p,
  text,
} from "./testFixtures";

const encode = (content: Parameters<typeof contentToEnrichedHtml>[0]) =>
  Either.getOrThrowWith(contentToEnrichedHtml(content), (error) => error);

const expectEncodeFailure = (
  content: Parameters<typeof contentToEnrichedHtml>[0],
  reason: EnrichedHtmlEncodeError["reason"],
) => {
  const result = contentToEnrichedHtml(content);
  expect(Either.isLeft(result)).toBe(true);
  if (Either.isLeft(result)) {
    expect(result.left.reason).toBe(reason);
  }
};

describe("contentToEnrichedHtml", () => {
  it("emits paragraphs and bare <br> for empty ones", () => {
    expect(encode(doc(p(text("Hello")), p(), p(text("World"))))).toBe(
      "<p>Hello</p><br><p>World</p>",
    );
  });

  it("escapes text and attribute entities (quotes only in attributes)", () => {
    expect(encode(doc(p(linked('a < b & "c"', 'https://x.test/?a=1&b="2"'))))).toBe(
      '<p><a href="https://x.test/?a=1&amp;b=&quot;2&quot;">a &lt; b &amp; "c"</a></p>',
    );
  });

  it("nests marks in canonical order regardless of input order", () => {
    expect(encode(doc(p(text("x", "strike", "bold", "underline"))))).toBe(
      "<p><b><u><s>x</s></u></b></p>",
    );
  });

  it("merges adjacent text runs with identical marks", () => {
    expect(encode(doc(p(text("bo", "bold"), text("ld", "bold"), text("!", "italic"))))).toBe(
      "<p><b>bold</b><i>!</i></p>",
    );
  });

  it("does not merge runs whose link targets differ", () => {
    expect(encode(doc(p(linked("a", "https://a.test"), linked("b", "https://b.test"))))).toBe(
      '<p><a href="https://a.test">a</a><a href="https://b.test">b</a></p>',
    );
  });

  it("emits hardBreak as <br> inside the paragraph", () => {
    expect(encode(doc(p(text("a"), { type: "hardBreak" }, text("b"))))).toBe("<p>a<br>b</p>");
  });

  it("fails on hardBreak when hardBreakAsBr is disabled", () => {
    const result = contentToEnrichedHtml(doc(p(text("a"), { type: "hardBreak" })), {
      hardBreakAsBr: false,
    });
    expect(Either.isLeft(result)).toBe(true);
  });

  it("emits headings for levels 1-3 and rejects others", () => {
    expect(encode(doc(heading(2, text("Title"))))).toBe("<h2>Title</h2>");
    expectEncodeFailure(doc(heading(4, text("Nope"))), "unsupportedNode");
  });

  it("emits blockquotes with paragraph lines and <br> for empty ones", () => {
    expect(encode(doc(blockquote(p(text("a")), p(), p(text("b")))))).toBe(
      "<blockquote><p>a</p><br><p>b</p></blockquote>",
    );
  });

  it("emits code blocks line by line, dropping the language attr", () => {
    expect(encode(doc(codeBlock("const a = 1;\n\nreturn a;", "python")))).toBe(
      "<codeblock><p>const a = 1;</p><br><p>return a;</p></codeblock>",
    );
  });

  it("escapes markup inside code blocks", () => {
    expect(encode(doc(codeBlock("if (a < b) return `<p>`;")))).toBe(
      "<codeblock><p>if (a &lt; b) return `&lt;p&gt;`;</p></codeblock>",
    );
  });

  it("emits flat lists", () => {
    expect(
      encode(
        doc(
          bulletList(listItem(p(text("one"))), listItem(p(text("two")))),
          orderedList(listItem(p(text("first")))),
        ),
      ),
    ).toBe("<ul><li>one</li><li>two</li></ul><ol><li>first</li></ol>");
  });

  it("rejects ordered lists with a non-default start", () => {
    expectEncodeFailure(
      doc({ attrs: { start: 5 }, content: [listItem(p(text("x")))], type: "orderedList" }),
      "unsupportedNode",
    );
  });

  it("rejects list items with more than one block", () => {
    expectEncodeFailure(
      doc(bulletList({ content: [p(text("a")), p(text("b"))], type: "listItem" })),
      "unsupportedNode",
    );
  });

  it("emits emoji as native unicode and rejects unknown shortcodes", () => {
    expect(encode(doc(p(emoji("rocket"))))).toBe("<p>🚀</p>");
    expectEncodeFailure(doc(p(emoji("definitely-not-an-emoji"))), "unknownEmoji");
  });

  it("emits mentions with reserved and data attributes", () => {
    expect(
      encode(doc(p(mention({ id: "member-1", itemType: "person", text: "Ada Lovelace" })))),
    ).toBe(
      '<p><mention text="@Ada Lovelace" indicator="@" data-id="member-1" data-mention-type="person">@Ada Lovelace</mention></p>',
    );
  });

  it("labels circle and post mentions without the indicator", () => {
    expect(encode(doc(p(mention({ id: "team-1", itemType: "circle", text: "Frens" }))))).toBe(
      '<p><mention text="Frens" indicator="@" data-id="team-1" data-mention-type="circle">Frens</mention></p>',
    );
  });

  it("falls back to the id as mention display text", () => {
    expect(encode(doc(p(mention({ id: "member-2" }))))).toBe(
      '<p><mention text="@member-2" indicator="@" data-id="member-2">@member-2</mention></p>',
    );
  });

  it("rejects attachment and rule nodes outright", () => {
    expectEncodeFailure(doc({ attrs: { src: "x" }, type: "image" }), "unsupportedNode");
    expectEncodeFailure(doc({ attrs: {}, type: "file" }), "unsupportedNode");
    expectEncodeFailure(doc({ type: "horizontalRule" }), "unsupportedNode");
  });

  it("rejects unsupported marks", () => {
    expectEncodeFailure(
      doc(p({ marks: [{ type: "highlight" }], text: "x", type: "text" })),
      "unsupportedMark",
    );
  });

  it("encodes an empty document to an empty string", () => {
    expect(encode(doc())).toBe("");
  });
});
