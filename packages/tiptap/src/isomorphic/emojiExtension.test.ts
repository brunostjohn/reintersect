// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { StarterKit } from "@tiptap/starter-kit";
import { afterEach, describe, expect, it } from "vitest";
import { Emoji } from "./emojiExtension";

const editors: Editor[] = [];

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

const typeIntoEditor = (text: string) => {
  const editor = new Editor({ extensions: [StarterKit, Emoji] });
  editors.push(editor);
  editor.commands.insertContent(text);

  return editor;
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
});

describe("Emoji presentation", () => {
  it.each([
    ["bangbang", "\u203C\uFE0F"],
    ["heart", "\u2764\uFE0F"],
    ["grinning", "\u{1F600}"],
  ])("writes %s as its emoji presentation sequence", (name, character) => {
    const editor = typeIntoEditor("");
    editor.commands.setEmoji(name);

    expect(editor.getText()).toBe(character);
  });

  it.each([
    ["FOUNDER MODE \u203C\uFE0F", "bangbang"],
    ["love it \u2764\uFE0F", "heart"],
    ["nice \u{1F600}", "grinning"],
    ["\u{1F575}\uFE0F\u200D\u2642\uFE0F", "man_detective"],
  ])("turns typed %s into an emoji node", (text, name) => {
    const editor = typeIntoEditor(text);

    expect(editor.getJSON().content?.[0]?.content?.at(-1)).toEqual({
      type: "emoji",
      attrs: { name },
    });
  });

  it.each(["FOUNDER MODE \u203C", "Reintersect\u2122", "\u00A9 2026", "\u2122\uFE0E"])(
    "keeps the text presentation character in %s as text",
    (text) => {
      const editor = typeIntoEditor(text);

      expect(editor.getJSON().content?.[0]?.content).toEqual([{ type: "text", text }]);
    },
  );
});
