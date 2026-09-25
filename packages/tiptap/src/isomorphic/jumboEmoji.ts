import type { JSONContent } from "@tiptap/core";
import { Array } from "effect";

export const JUMBO_EMOJI_MAX = 6;
export const JUMBO_EMOJI_CLASS = "emoji-jumbo";

export interface InlineChild {
  readonly type: string;
  readonly text?: string | null;
}

const isEmojiChild = ({ type }: InlineChild) => type === "emoji" || type === "customEmoji";

const isBlankText = ({ type, text }: InlineChild) =>
  type === "text" && (text ?? "").trim().length === 0;

export const isJumboEmojiParagraph = (children: ReadonlyArray<InlineChild>) => {
  const emojiCount = Array.filter(children, isEmojiChild).length;

  return (
    emojiCount >= 1 &&
    emojiCount <= JUMBO_EMOJI_MAX &&
    Array.every(children, (child) => isEmojiChild(child) || isBlankText(child))
  );
};

export const jsonInlineChildren = (node: JSONContent): ReadonlyArray<InlineChild> =>
  Array.map(node.content ?? [], ({ type, text }) => ({ type: type ?? "", text: text ?? null }));
