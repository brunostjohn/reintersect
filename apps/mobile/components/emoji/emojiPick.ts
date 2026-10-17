import type { CustomEmojiPickSurface, EmojiPick } from "./types";
import { customReactionKey } from "@reintersect/effect/schema/reactionKey";
import { customEmojiShortcode } from "@reintersect/tiptap/isomorphic";

export const recentKeyOf = (pick: EmojiPick) =>
  pick.kind === "standard" ? pick.native : customReactionKey(pick.item.id);

export const deliveredEmoji = (pick: EmojiPick, surface: CustomEmojiPickSurface | undefined) => {
  if (pick.kind === "standard") return pick.native;
  if (surface === "composer") return `${customEmojiShortcode(pick.item.name)} `;

  return customReactionKey(pick.item.id);
};
