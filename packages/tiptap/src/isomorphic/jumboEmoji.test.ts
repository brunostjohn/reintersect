import { describe, expect, it } from "vitest";
import { isJumboEmojiParagraph, JUMBO_EMOJI_MAX, jsonInlineChildren } from "./jumboEmoji";

const emoji = { type: "emoji" };
const customEmoji = { type: "customEmoji" };
const emojis = (count: number) => Array.from({ length: count }, () => emoji);

describe("isJumboEmojiParagraph", () => {
  it("enlarges a single emoji", () => {
    expect(isJumboEmojiParagraph([emoji])).toBe(true);
  });

  it("enlarges up to the maximum number of emoji", () => {
    expect(isJumboEmojiParagraph(emojis(JUMBO_EMOJI_MAX))).toBe(true);
  });

  it("keeps a paragraph over the maximum at text size", () => {
    expect(isJumboEmojiParagraph(emojis(JUMBO_EMOJI_MAX + 1))).toBe(false);
  });

  it("keeps emoji beside words at text size", () => {
    expect(isJumboEmojiParagraph([emoji, { type: "text", text: " nice" }])).toBe(false);
  });

  it("ignores whitespace between emoji", () => {
    expect(isJumboEmojiParagraph([emoji, { type: "text", text: "  " }, emoji])).toBe(true);
  });

  it("does not enlarge an empty paragraph", () => {
    expect(isJumboEmojiParagraph([])).toBe(false);
    expect(isJumboEmojiParagraph([{ type: "text", text: " " }])).toBe(false);
  });

  it("keeps a paragraph with a line break at text size", () => {
    expect(isJumboEmojiParagraph([emoji, { type: "hardBreak" }, emoji])).toBe(false);
  });

  it("enlarges a mix of standard and custom emoji", () => {
    expect(isJumboEmojiParagraph([customEmoji, emoji, customEmoji])).toBe(true);
  });

  it("reads inline children from a JSON paragraph", () => {
    const children = jsonInlineChildren({
      type: "paragraph",
      content: [
        { type: "customEmoji", attrs: { id: "emoji-1", name: "party" } },
        { type: "text", text: " " },
        { type: "emoji", attrs: { name: "smile" } },
      ],
    });

    expect(children).toEqual([
      { type: "customEmoji", text: null },
      { type: "text", text: " " },
      { type: "emoji", text: null },
    ]);
    expect(isJumboEmojiParagraph(children)).toBe(true);
  });
});
