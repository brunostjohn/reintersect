import { generateText } from "@tiptap/core";
import { generateHTML, generateJSON } from "@tiptap/html/server";
import { describe, expect, it } from "vitest";
import { getBaseExtensions } from "#isomorphic/extensions.ts";
import { makeCustomEmojiNode } from "./attrs.ts";

const extensions = getBaseExtensions({ type: "posts" });

const document = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "hello " },
        makeCustomEmojiNode({ id: "emoji-1", name: "party" }),
        { type: "text", text: " world" },
      ],
    },
  ],
};

describe("custom emoji node", () => {
  it("renders its identity and a shortcode fallback into HTML", () => {
    const html = generateHTML(document, extensions);

    expect(html).toContain('data-type="customEmoji"');
    expect(html).toContain('data-id="emoji-1"');
    expect(html).toContain('data-name="party"');
    expect(html).toContain(":party:");
  });

  it("round-trips its attrs through HTML", () => {
    expect(generateJSON(generateHTML(document, extensions), extensions)).toEqual(document);
  });

  it("does not parse a span whose name is invalid", () => {
    const json = generateJSON(
      '<p><span data-type="customEmoji" data-id="emoji-1" data-name="Bad Name">:Bad Name:</span></p>',
      extensions,
    );

    expect(JSON.stringify(json)).not.toContain("customEmoji");
  });

  it("renders as a shortcode in plain text", () => {
    expect(generateText(document, extensions)).toBe("hello :party: world");
  });
});
