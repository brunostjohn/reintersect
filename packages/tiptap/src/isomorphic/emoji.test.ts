// @vitest-environment jsdom
import { generateHTML } from "@tiptap/html";
import { describe, expect, it } from "vitest";
import { Emoji } from "./emoji";
import { getBaseExtensions } from "./extensions";

const emojiDoc = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "hey " },
        { type: "emoji", attrs: { name: "smile" } },
      ],
    },
  ],
};

describe("Emoji storage memoization", () => {
  it("reuses one computed storage across reads of the same emoji set", () => {
    const first = Emoji.configure();
    const second = Emoji.configure();

    expect(first.storage.isSupported).toBe(second.storage.isSupported);
    expect(first.storage.isSupported).toBe(first.storage.isSupported);
  });

  it("still exposes the full emoji set", () => {
    const { storage } = Emoji.configure();

    expect(Array.isArray(storage.emojis)).toBe(true);
    expect(storage.emojis.length).toBeGreaterThan(1000);
    expect(typeof storage.isSupported).toBe("function");
  });

  it("computes separate storage for a custom emoji set", () => {
    const custom = [
      { name: "custom", shortcodes: ["custom"], tags: [], group: "", emoticons: [], version: 1 },
    ];
    const configured = Emoji.configure({ emojis: custom });

    expect(configured.storage.emojis).toBe(custom);
    expect(configured.storage.isSupported).not.toBe(Emoji.configure().storage.isSupported);
  });

  it("renders an emoji node through the base extensions", () => {
    const html = generateHTML(emojiDoc, getBaseExtensions({ type: "posts" }));

    expect(html).toContain('data-type="emoji"');
  });
});
