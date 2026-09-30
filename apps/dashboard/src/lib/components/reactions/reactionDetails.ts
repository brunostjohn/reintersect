import type { CustomEmojiAdapter } from "@reintersect/tiptap-svelte";
import { m } from "@reintersect/copy/messages";
import { decodeReactionKey } from "@reintersect/effect/schema";
import { getStandardEmojiShortcode } from "@reintersect/ui/emojiPicker";

export interface ReactionDetailsContext {
  open: (emoji: string) => void;
}

export const REACTION_DETAILS_CONTEXT = Symbol("reactionDetails");

export const getReactionLabel = (emoji: string, customEmojiAdapter?: CustomEmojiAdapter) => {
  const key = decodeReactionKey(emoji);
  if (key._tag === "custom") {
    const record = customEmojiAdapter?.byId(key.customEmojiId);
    return record ? `:${record.name}:` : m.composer_reaction_unavailable_custom_emoji();
  }

  const shortcode = getStandardEmojiShortcode(emoji);
  return shortcode ? `:${shortcode}:` : emoji;
};
