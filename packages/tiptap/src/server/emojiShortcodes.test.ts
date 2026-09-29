import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Either, Schema } from "effect";
import { documentNode, paragraphNode, textNode } from "#isomorphic/contentBuilders.ts";
import { TiptapDocumentValidationSchema } from "#isomorphic/validators.ts";
import { resolveEmojiShortcodes } from "./emojiShortcodes";
import { markdownToDocument } from "./markdownDocument";

const PARROT = { id: "emoji-parrot", name: "party_parrot" };
const SHIP = { id: "emoji-ship", name: "ship.it+1" };
const PARTY = { id: "emoji-party", name: "party" };

const customEmoji = new Map([
  ["party_parrot", PARROT],
  ["parrot", PARROT],
  ["ship.it+1", SHIP],
  ["party", PARTY],
]);

const BOLD = [{ type: "bold" }];
const LINK = [{ type: "link", attrs: { href: "https://example.com/:tada:" } }];

const resolve = (content: ReadonlyArray<JSONContent>) =>
  resolveEmojiShortcodes({ document: documentNode([paragraphNode(content)]), customEmoji });

const inline = (document: JSONContent) => document.content?.[0]?.content;

const decodeDocument = Schema.decodeUnknownEither(TiptapDocumentValidationSchema);

describe("resolveEmojiShortcodes", () => {
  it("turns custom shortcodes into customEmoji nodes, ignoring case", () => {
    expect(inline(resolve([textNode("Ship it :Party_Parrot: now")]))).toEqual([
      textNode("Ship it "),
      { type: "customEmoji", attrs: PARROT },
      textNode(" now"),
    ]);
  });

  it("resolves an alias to the canonical custom name", () => {
    expect(inline(resolve([textNode(":parrot:")]))).toEqual([
      { type: "customEmoji", attrs: PARROT },
    ]);
  });

  it("accepts plus and dot in custom names", () => {
    expect(inline(resolve([textNode("go :ship.it+1:")]))).toEqual([
      textNode("go "),
      { type: "customEmoji", attrs: SHIP },
    ]);
  });

  it("turns standard shortcodes into emoji nodes by canonical name", () => {
    expect(inline(resolve([textNode(":tada: :thumbsup::star-struck:")]))).toEqual([
      { type: "emoji", attrs: { name: "tada" } },
      textNode(" "),
      { type: "emoji", attrs: { name: "+1" } },
      { type: "emoji", attrs: { name: "star_struck" } },
    ]);
  });

  it("prefers a custom emoji over a standard shortcode with the same name", () => {
    expect(inline(resolve([textNode(":party: :tada:")]))).toEqual([
      { type: "customEmoji", attrs: PARTY },
      textNode(" "),
      { type: "emoji", attrs: { name: "tada" } },
    ]);
  });

  it("leaves unknown shortcodes and times as text", () => {
    const content = [textNode("Meet at 10:30:45 about :not_a_real_emoji:")];

    expect(inline(resolve(content))).toEqual(content);
  });

  it("turns unicode emoji characters into emoji nodes", () => {
    expect(inline(resolve([textNode("Shipped 🎉 and :fire:")]))).toEqual([
      textNode("Shipped "),
      { type: "emoji", attrs: { name: "tada" } },
      textNode(" and "),
      { type: "emoji", attrs: { name: "fire" } },
    ]);
  });

  it("keeps the text marks on every split segment", () => {
    expect(inline(resolve([textNode("big :parrot: day 🎉", BOLD)]))).toEqual([
      textNode("big ", BOLD),
      { type: "customEmoji", attrs: PARROT, marks: BOLD },
      textNode(" day ", BOLD),
      { type: "emoji", attrs: { name: "tada" }, marks: BOLD },
    ]);
  });

  it("leaves code spans, link text, and code blocks untouched", () => {
    const code = textNode(":tada: 🎉", [{ type: "code" }]);
    const link = textNode(":parrot: 🎉", LINK);
    const codeBlock = {
      type: "codeBlock",
      attrs: { language: null },
      content: [textNode(":tada: 🎉")],
    };
    const document = documentNode([paragraphNode([code, link]), codeBlock]);

    expect(resolveEmojiShortcodes({ document, customEmoji })).toEqual(document);
  });

  it("returns the document unchanged when nothing resolves", () => {
    const document = documentNode([paragraphNode([textNode("Plain words.")])]);

    expect(resolveEmojiShortcodes({ document, customEmoji: new Map() })).toEqual(document);
  });

  it.effect("produces a valid reply from agent Markdown", () =>
    Effect.gen(function* () {
      const markdown = [
        "**Nice** work :parrot: :tada:",
        "",
        "- item 🎉 with `:tada:`",
        "- [docs :tada:](https://example.com)",
        "",
        "```",
        ":tada:",
        "```",
      ].join("\n");
      const document = resolveEmojiShortcodes({
        document: yield* markdownToDocument({ markdown, type: "comments" }),
        customEmoji,
      });

      expect(Either.isRight(decodeDocument({ type: "comments", document }))).toBe(true);
      expect(JSON.stringify(document)).toContain('"text":":tada:"');
      expect(document.content?.[0]).toEqual(
        paragraphNode([
          textNode("Nice", BOLD),
          textNode(" work "),
          { type: "customEmoji", attrs: PARROT },
          textNode(" "),
          { type: "emoji", attrs: { name: "tada" } },
        ]),
      );
    }),
  );
});
