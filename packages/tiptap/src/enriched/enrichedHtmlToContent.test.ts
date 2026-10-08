import type { EnrichedHtmlParseError } from "#errors/enrichedHtml.ts";
import { Either } from "effect";
import { describe, expect, it } from "vitest";
import { enrichedHtmlToContent } from "./enrichedHtmlToContent";
import {
  blockquote,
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

const parse = (html: string) =>
  Either.getOrThrowWith(enrichedHtmlToContent(html), (error) => error);

const expectParseFailure = (html: string, reason: EnrichedHtmlParseError["reason"]) => {
  const result = enrichedHtmlToContent(html);
  expect(Either.isLeft(result)).toBe(true);
  if (Either.isLeft(result)) {
    expect(result.left.reason).toBe(reason);
  }
};

describe("enrichedHtmlToContent", () => {
  it("parses paragraphs and block-level <br> as empty paragraphs", () => {
    expect(parse("<p>Hello</p><br><p>World</p>")).toStrictEqual(
      doc(p(text("Hello")), p(), p(text("World"))),
    );
  });

  it("parses an empty string to an empty document", () => {
    expect(parse("")).toStrictEqual(doc());
  });

  it("unwraps html/head/body wrappers", () => {
    expect(parse("<html><head></head><body><p>x</p></body></html>")).toStrictEqual(
      doc(p(text("x"))),
    );
  });

  it("decodes entities in text and attributes", () => {
    expect(
      parse('<p><a href="https://x.test/?a=1&amp;b=2">a &lt; b &amp; c</a></p>'),
    ).toStrictEqual(doc(p(linked("a < b & c", "https://x.test/?a=1&b=2"))));
  });

  it("sorts nested marks into canonical order", () => {
    expect(parse("<p><s><u><b>x</b></u></s></p>")).toStrictEqual(
      doc(p(text("x", "bold", "underline", "strike"))),
    );
  });

  it("merges adjacent text runs emitted as separate tags", () => {
    expect(parse("<p><b>bo</b><b>ld</b></p>")).toStrictEqual(doc(p(text("bold", "bold"))));
  });

  it("reconstructs link marks with the web extension defaults", () => {
    expect(parse('<p><a href="https://a.test">a</a></p>')).toStrictEqual(
      doc(p(linked("a", "https://a.test"))),
    );
  });

  it("parses inline <br> as hardBreak", () => {
    expect(parse("<p>a<br>b</p>")).toStrictEqual(
      doc(p(text("a"), { type: "hardBreak" }, text("b"))),
    );
  });

  it("parses headings h1-h3 and fails closed on h4-h6", () => {
    expect(parse("<h3>T</h3>")).toStrictEqual(doc(heading(3, text("T"))));
    expectParseFailure("<h4>T</h4>", "unexpectedTag");
  });

  it("parses blockquotes with paragraph lines and <br> gaps", () => {
    expect(parse("<blockquote><p>a</p><br><p>b</p></blockquote>")).toStrictEqual(
      doc(blockquote(p(text("a")), p(), p(text("b")))),
    );
  });

  it("joins codeblock lines into one text node with the default language", () => {
    expect(parse("<codeblock><p>const a = 1;</p><br><p>return a;</p></codeblock>")).toStrictEqual(
      doc(codeBlock("const a = 1;\n\nreturn a;")),
    );
  });

  it("wraps list item content in a single paragraph", () => {
    expect(parse("<ol><li>first</li><li></li></ol>")).toStrictEqual(
      doc(orderedList(listItem(p(text("first"))), listItem(p()))),
    );
  });

  it("materializes all mention attrs with null defaults", () => {
    expect(
      parse(
        '<p><mention text="Ada" indicator="@" data-id="member-1" data-mention-type="person">Ada</mention></p>',
      ),
    ).toStrictEqual(doc(p(mention({ id: "member-1", itemType: "person", text: "Ada" }))));
  });

  it("reads mention attributes the native editor renamed when it re-parsed its HTML", () => {
    expect(
      parse(
        '<p><mention text="@Ada" indicator="@" id="member-1" type="person" emoji="🙂" context="Frens">@Ada</mention></p>',
      ),
    ).toStrictEqual(
      doc(
        p(
          mention({
            contextLabel: "Frens",
            emoji: "🙂",
            id: "member-1",
            itemType: "person",
            text: "Ada",
          }),
        ),
      ),
    );
  });

  it("stores mention text without the editor's @ label", () => {
    expect(
      parse(
        '<p><mention text="@Ada" indicator="@" data-id="member-1" data-mention-type="person">@Ada</mention></p>',
      ),
    ).toStrictEqual(doc(p(mention({ id: "member-1", itemType: "person", text: "Ada" }))));
    expect(
      parse(
        '<p><mention text="@home" indicator="@" data-id="team-1" data-mention-type="circle">@home</mention></p>',
      ),
    ).toStrictEqual(doc(p(mention({ id: "team-1", itemType: "circle", text: "@home" }))));
  });

  it("re-atomizes known unicode emoji outside code marks", () => {
    expect(parse("<p>Ship it 🚀</p>")).toStrictEqual(doc(p(text("Ship it "), emoji("rocket"))));
    expect(parse("<p><code>🚀</code></p>")).toStrictEqual(doc(p(text("🚀", "code"))));
  });

  it("leaves ZWJ-joined fragments as literal text", () => {
    expect(parse("<p>\u{1F44D}‍\u{1F44E}</p>")).toStrictEqual(doc(p(text("\u{1F44D}‍\u{1F44E}"))));
  });

  it("fails closed on checkbox lists", () => {
    expectParseFailure('<ul data-type="checkbox"><li checked>x</li></ul>', "checkboxList");
    expectParseFailure("<ul><li checked>x</li></ul>", "checkboxList");
  });

  it("fails closed on images, unknown tags, aliases, and attributes", () => {
    expectParseFailure('<p><img src="x.png" width="1" height="1"/></p>', "imageTag");
    expectParseFailure("<div>x</div>", "unknownTag");
    expectParseFailure("<p><strong>x</strong></p>", "unknownTag");
    expectParseFailure('<p style="text-align:center">x</p>', "invalidAttribute");
    expectParseFailure("<p>&copy;</p>", "unknownEntity");
  });

  it("fails closed on unbalanced and malformed markup", () => {
    expectParseFailure("<p>never closed", "unbalancedTag");
    expectParseFailure("<p></b></p>", "unbalancedTag");
    expectParseFailure("<p>a < b</p>", "malformedTag");
    expectParseFailure("bare text", "unexpectedText");
  });
});
