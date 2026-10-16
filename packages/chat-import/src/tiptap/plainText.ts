import type { JSONContent } from "#types";
import {
  customEmojiAttrsOption,
  customEmojiShortcode,
  mentionAttrsOption,
} from "@reintersect/tiptap/isomorphic";
import { Array, Option } from "effect";

const mentionPrefix = {
  person: "@",
  circle: "#",
  post: "",
  agentConversation: "",
  reintersect: "@",
  app: "@",
};

const inlinePlainText = (node: JSONContent): string => {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  if (node.type === "mention") {
    return Option.match(mentionAttrsOption(node.attrs), {
      onNone: () => "",
      onSome: (attrs) => `${mentionPrefix[attrs.itemType]}${attrs.text ?? ""}`,
    });
  }
  if (node.type === "customEmoji") {
    return Option.match(customEmojiAttrsOption(node.attrs), {
      onNone: () => "",
      onSome: ({ name }) => customEmojiShortcode(name),
    });
  }

  return Array.map(node.content ?? [], inlinePlainText).join("");
};

const TEXT_BLOCKS = new Set(["paragraph", "codeBlock", "heading"]);

const blockPlainText = (node: JSONContent): string =>
  TEXT_BLOCKS.has(node.type ?? "")
    ? inlinePlainText(node)
    : Array.map(node.content ?? [], blockPlainText).join("\n");

export const blocksPlainText = (blocks: ReadonlyArray<JSONContent>) =>
  Array.map(blocks, blockPlainText).join("\n").trim();

export const nodesPlainText = (nodes: ReadonlyArray<JSONContent>) =>
  Array.map(nodes, inlinePlainText).join("");
