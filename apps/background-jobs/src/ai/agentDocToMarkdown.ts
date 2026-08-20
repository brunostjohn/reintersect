import type { JSONContent } from "@tiptap/core";
import { serializeAgentMention } from "@reintersect/tiptap/isomorphic";

const BLOCK_SEPARATOR = "\n\n";
const BULLET_MARKER = "- ";

const mentionToken = (attrs: JSONContent["attrs"]) => {
  const itemType = attrs?.itemType;
  const id = attrs?.id;
  const label = typeof attrs?.text === "string" ? attrs.text : undefined;

  if (typeof itemType === "string" && typeof id === "string") {
    const tag = serializeAgentMention({ itemType, id, label });

    if (tag) return tag;
  }

  return label ?? "";
};

const emojiToken = (attrs: JSONContent["attrs"]) => {
  const name = attrs?.name;

  return typeof name === "string" ? `:${name}:` : "";
};

const inlineToMarkdown = (node: JSONContent): string => {
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  if (node.type === "mention") return mentionToken(node.attrs);
  if (node.type === "emoji") return emojiToken(node.attrs);

  return (node.content ?? []).map(inlineToMarkdown).join("");
};

const prefixFirstLine = (value: string, marker: string, continuation: string) => {
  const [first = "", ...rest] = value.split("\n");

  return [
    `${marker}${first}`,
    ...rest.map((line) => (line.length === 0 ? line : `${continuation}${line}`)),
  ].join("\n");
};

const orderedListStart = (attrs: JSONContent["attrs"]) => {
  const start = attrs?.start;

  return typeof start === "number" ? start : 1;
};

const listToMarkdown = (node: JSONContent): string => {
  const start = orderedListStart(node.attrs);

  return (node.content ?? [])
    .map((item, index) => {
      const marker = node.type === "orderedList" ? `${start + index}. ` : BULLET_MARKER;
      const body = (item.content ?? []).map(blockToMarkdown).join("\n");

      return prefixFirstLine(body, marker, " ".repeat(marker.length));
    })
    .join("\n");
};

const blockToMarkdown = (node: JSONContent): string => {
  if (node.type === "bulletList" || node.type === "orderedList") return listToMarkdown(node);
  if (node.type === "paragraph") return (node.content ?? []).map(inlineToMarkdown).join("");
  if (node.type === "text" || node.type === "mention" || node.type === "emoji") {
    return inlineToMarkdown(node);
  }

  return (node.content ?? []).map(blockToMarkdown).join(BLOCK_SEPARATOR);
};

export const agentDocToMarkdown = (doc: JSONContent): string =>
  (doc.content ?? [])
    .map(blockToMarkdown)
    .filter((block) => block.trim().length > 0)
    .join(BLOCK_SEPARATOR)
    .trim();
