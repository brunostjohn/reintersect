import type { DOMOutputSpec, Node } from "@tiptap/pm/model";
import {
  type InlineChild,
  isJumboEmojiParagraph,
  JUMBO_EMOJI_CLASS,
} from "@reintersect/tiptap/isomorphic";
import { Array } from "effect";

export const pmInlineChildren = (node: Node) =>
  Array.map(
    node.content.content,
    (child): InlineChild => ({
      type: child.type.name,
      text: child.text ?? null,
    }),
  );

export const paragraphOutputSpec = (children: ReadonlyArray<InlineChild>): DOMOutputSpec => [
  "p",
  isJumboEmojiParagraph(children) ? { class: JUMBO_EMOJI_CLASS } : {},
  0,
];
