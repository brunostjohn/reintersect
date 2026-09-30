import type { JSONContent } from "@tiptap/core";
import { mentionAttrsOption } from "@reintersect/tiptap/isomorphic";
import { Option } from "effect";

export const mentionText = (node: JSONContent) =>
  Option.match(mentionAttrsOption(node.attrs), {
    onNone: () => "@",
    onSome: ({ id, itemType, text }) => `${itemType === "person" ? "@" : ""}${text ?? id}`,
  });

export const withoutMentions = (node: JSONContent): JSONContent => {
  if (node.type === "mention") return { type: "text", text: mentionText(node) };
  if (node.content === undefined) return node;

  return { ...node, content: node.content.map(withoutMentions) };
};
