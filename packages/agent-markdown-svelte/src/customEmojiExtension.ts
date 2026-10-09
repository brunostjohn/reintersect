import type { Extension } from "svelte-streamdown";
import { CUSTOM_EMOJI_SHORTCODE_PATTERN } from "@reintersect/effect/schema/customEmoji";

export const CUSTOM_EMOJI_TAG_NAME = "CustomEmoji";

const LEADING_SHORTCODE = new RegExp(`^${CUSTOM_EMOJI_SHORTCODE_PATTERN.source}`);

export const customEmojiShortcode: Extension = {
  name: "customEmoji",
  level: "inline",
  start: (source) => {
    const index = source.search(CUSTOM_EMOJI_SHORTCODE_PATTERN);

    return index === -1 ? undefined : index;
  },
  tokenizer: (source) => {
    const match = LEADING_SHORTCODE.exec(source);

    if (!match) return undefined;

    return {
      type: "mdx",
      raw: match[0],
      tagName: CUSTOM_EMOJI_TAG_NAME,
      attributes: { name: match[1] ?? "" },
      selfClosing: true,
    };
  },
};
