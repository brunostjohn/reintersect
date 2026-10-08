import type { JSONContent } from "@tiptap/core";
import { Either } from "effect";
import { describe, expect, it } from "vitest";
import { contentToEnrichedHtml } from "./contentToEnrichedHtml";
import { enrichedHtmlToContent } from "./enrichedHtmlToContent";
import { reconcileCodeBlockLanguages } from "./reconcile";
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

const roundTrip = (content: JSONContent): JSONContent => {
  const html = Either.getOrThrowWith(contentToEnrichedHtml(content), (error) => error);
  return Either.getOrThrowWith(enrichedHtmlToContent(html), (error) => error);
};

describe("enriched round-trip", () => {
  it.each<[string, JSONContent]>([
    ["plain paragraphs", doc(p(text("First")), p(), p(text("Last")))],
    [
      "every mark",
      doc(
        p(
          text("b", "bold"),
          text("i", "italic"),
          text("u", "underline"),
          text("s", "strike"),
          text("c", "code"),
          linked("l", "https://x.test"),
        ),
      ),
    ],
    ["stacked marks in canonical order", doc(p(text("x", "bold", "italic", "strike")))],
    ["hard breaks", doc(p(text("a"), { type: "hardBreak" }, text("b")))],
    ["headings", doc(heading(1, text("One")), heading(2, text("Two")), heading(3, text("Three")))],
    ["heading with marks", doc(heading(2, text("plain "), text("em", "italic")))],
    ["blockquote", doc(blockquote(p(text("quoted")), p(), p(text("more"))))],
    ["code block", doc(codeBlock("const a = 1;\n\nreturn a;"))],
    ["empty code block", doc(codeBlock(""))],
    [
      "lists",
      doc(
        bulletList(listItem(p(text("one"))), listItem(p())),
        orderedList(listItem(p(text("first", "bold")))),
      ),
    ],
    ["emoji atom", doc(p(text("Ship it "), emoji("rocket")))],
    [
      "mention",
      doc(
        p(
          mention({ id: "member-1", itemType: "person", text: "Ada Lovelace" }),
          text(" please review"),
        ),
      ),
    ],
    [
      "mention with emoji and context",
      doc(
        p(
          mention({
            contextLabel: "frens",
            emoji: "🚀",
            id: "c1",
            itemType: "circle",
            text: "launch",
          }),
        ),
      ),
    ],
    ["whitespace fidelity", doc(p(text("  spaced   out nbsp  ")))],
    ["empty document", doc()],
  ])("round-trips %s", (_label, content) => {
    expect(roundTrip(content)).toStrictEqual(content);
  });

  it("canonicalizes emoji shortcode aliases to one name", () => {
    const aliased = roundTrip(doc(p(emoji("thumbsup"))));
    const canonical = roundTrip(doc(p(emoji("+1"))));
    expect(aliased).toStrictEqual(canonical);
  });

  it("atomizes unicode emoji that web authors typed as plain text", () => {
    expect(roundTrip(doc(p(text("Ship it 🚀"))))).toStrictEqual(
      doc(p(text("Ship it "), emoji("rocket"))),
    );
  });

  it("merges fragmented text runs with identical marks", () => {
    expect(roundTrip(doc(p(text("bo", "bold"), text("ld", "bold"))))).toStrictEqual(
      doc(p(text("bold", "bold"))),
    );
  });

  it("normalizes mark order to canonical", () => {
    expect(roundTrip(doc(p(text("x", "strike", "bold"))))).toStrictEqual(
      doc(p(text("x", "bold", "strike"))),
    );
  });

  it("backfills mention text from the id", () => {
    expect(roundTrip(doc(p(mention({ id: "member-2" }))))).toStrictEqual(
      doc(p(mention({ id: "member-2", text: "member-2" }))),
    );
  });

  it("resets code block languages, restored by index reconciliation", () => {
    const previous = doc(codeBlock("a", "python"), p(text("between")), codeBlock("b", "rust"));
    const parsed = roundTrip(previous);
    expect(parsed).toStrictEqual(doc(codeBlock("a"), p(text("between")), codeBlock("b")));

    expect(reconcileCodeBlockLanguages({ next: parsed, previous })).toStrictEqual(previous);
  });
});
