/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { JSONContent } from "@tiptap/core";
import type { CustomEmojiItem } from "./types";
import { hasCustomEmojiShortcode, resolveCustomEmojiShortcodes } from "./customEmojiShortcodes";

const party: CustomEmojiItem = {
  id: "emoji-1",
  name: "partyparrot",
  aliases: ["parrot"],
  teamId: null,
  uri: undefined,
};

const doc = (...content: JSONContent[]): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content }],
});

const resolve = (content: JSONContent) => resolveCustomEmojiShortcodes({ content, items: [party] });

describe("resolveCustomEmojiShortcodes", () => {
  it("turns known shortcodes and aliases into custom emoji nodes, case-insensitively", () => {
    expect(resolve(doc({ type: "text", text: "hi :partyparrot: and :PARROT:!" }))).toEqual(
      doc(
        { type: "text", text: "hi " },
        { type: "customEmoji", attrs: { id: "emoji-1", name: "partyparrot" } },
        { type: "text", text: " and " },
        { type: "customEmoji", attrs: { id: "emoji-1", name: "partyparrot" } },
        { type: "text", text: "!" },
      ),
    );
  });

  it("leaves unknown shortcodes as text", () => {
    const content = doc({ type: "text", text: "nope :unknown: here" });

    expect(resolve(content)).toEqual(content);
  });

  it("keeps the marks of the surrounding text on the emoji", () => {
    const bold = [{ type: "bold" }];

    expect(resolve(doc({ type: "text", text: ":parrot:", marks: bold }))).toEqual(
      doc({ type: "customEmoji", attrs: { id: "emoji-1", name: "partyparrot" }, marks: bold }),
    );
  });

  it("skips code, links and code blocks", () => {
    const content: JSONContent = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: ":parrot:", marks: [{ type: "code" }] },
            { type: "text", text: ":parrot:", marks: [{ type: "link", attrs: { href: "x" } }] },
          ],
        },
        { type: "codeBlock", content: [{ type: "text", text: ":parrot:" }] },
      ],
    };

    expect(resolve(content)).toEqual(content);
  });

  it("returns the content untouched when the workspace has no custom emoji", () => {
    const content = doc({ type: "text", text: ":parrot:" });

    expect(resolveCustomEmojiShortcodes({ content, items: [] })).toBe(content);
  });
});

describe("hasCustomEmojiShortcode", () => {
  it("finds a shortcode in plain text, case-insensitively", () => {
    expect(hasCustomEmojiShortcode(doc({ type: "text", text: "hi :PartyParrot:" }))).toBe(true);
  });

  it("finds a shortcode nested inside lists", () => {
    const content: JSONContent = {
      type: "doc",
      content: [
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [{ type: "paragraph", content: [{ type: "text", text: ":parrot:" }] }],
            },
          ],
        },
      ],
    };

    expect(hasCustomEmojiShortcode(content)).toBe(true);
  });

  it("ignores text without shortcodes", () => {
    expect(hasCustomEmojiShortcode(doc({ type: "text", text: "no emoji: here" }))).toBe(false);
  });

  it("ignores shortcodes inside code, links and code blocks", () => {
    const content: JSONContent = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: ":parrot:", marks: [{ type: "code" }] },
            { type: "text", text: ":parrot:", marks: [{ type: "link", attrs: { href: "x" } }] },
          ],
        },
        { type: "codeBlock", content: [{ type: "text", text: ":parrot:" }] },
      ],
    };

    expect(hasCustomEmojiShortcode(content)).toBe(false);
  });
});
