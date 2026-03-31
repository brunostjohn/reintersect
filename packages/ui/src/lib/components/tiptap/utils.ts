import type { Extensions, JSONContent } from "@tiptap/core";
import type { UploadReturnType } from "$lib/components/tiptap/image/utils";
import { randomId } from "$lib/components/tiptap/image/utils";

export const appendIf = (condition: boolean, ...args: Extensions) => {
  if (condition) {
    return args;
  }
  return [];
};

type Invariant = (condition: unknown, message?: string) => asserts condition;

export const invariant: Invariant = (condition: unknown, msg?: string) => {
  if (!condition) {
    throw new Error(msg);
  }
};

export const runIfFn = <T>(value: T | ((...args: unknown[]) => T), ...args: unknown[]): T =>
  typeof value === "function" ? (value as (...args: unknown[]) => T)(...args) : value;

export const normalizeUploadResponse = (res: UploadReturnType) => ({
  src: typeof res === "string" ? res : res.src,
  id: typeof res === "string" ? randomId() : res.id,
});

const ACCEPTED_TYPES = ["paragraph", "text", "hardBreak"];

const isEmptyBlock = (block: JSONContent) => {
  if (!ACCEPTED_TYPES.includes(block.type ?? "")) return false;

  if (
    !("content" in block && block.content?.length) ||
    (block.type === "text" && (!("text" in block) || block.text?.trim().length === 0))
  ) {
    return true;
  }

  // For text, check if content is empty or only contains hard breaks
  return block.content.every(
    (content) =>
      content.type === "hardBreak" ||
      (content.type === "text" && (!content.text || content.text.trim().length === 0)),
  );
};

export const isEmptyContent = (content: JSONContent) => {
  if (!(content && content.content && content.content.length)) return true;
  return content.content.every(isEmptyBlock);
};

const trimContentArray = (contentArray: JSONContent[]) => {
  if (!contentArray?.length) return contentArray;

  // Find first non-empty block from start
  let startIndex = 0;
  while (startIndex < contentArray.length && isEmptyBlock(contentArray[startIndex])) {
    startIndex += 1;
  }

  // Find first non-empty block from end
  let endIndex = contentArray.length - 1;
  while (endIndex > startIndex && isEmptyBlock(contentArray[endIndex])) {
    endIndex -= 1;
  }

  return contentArray.slice(startIndex, endIndex + 1);
};
const trimBlockStart = (block: JSONContent) => {
  if (block.type !== "paragraph" || !block.content?.length) {
    return block;
  }

  while (true) {
    if (block.content.at(0)?.type === "hardBreak") {
      block.content.shift();
    } else if (block.content.at(0)?.type === "text") {
      block.content[0].text = block.content[0].text!.trimStart();
      if (block.content[0].text.length) {
        break;
      }

      block.content.shift();
    } else {
      break;
    }
  }

  return block;
};

const trimBlockEnd = (block: JSONContent) => {
  if (block.type !== "paragraph" || !block.content?.length) {
    return block;
  }

  while (block.content.at(-1)?.type === "hardBreak" || block.content.at(-1)?.text?.trim() === "") {
    block.content.pop();
  }

  const lastContent = block.content.at(-1);
  if (lastContent?.type === "text") {
    lastContent.text = lastContent.text?.trim();
  }

  return block;
};

export const trimJsonContent = (content: JSONContent) => {
  if (!content?.content) return content;

  const trimmedContent = trimContentArray(content.content);

  if (trimmedContent.length) {
    trimmedContent[0] = trimBlockStart(trimmedContent[0]);
  }

  if (trimmedContent.at(-1)) {
    trimmedContent[trimmedContent.length - 1] = trimBlockEnd(trimmedContent.at(-1)!);

    // If the last block is empty after trimming, remove it
    if (isEmptyBlock(trimmedContent.at(-1)!)) {
      trimmedContent.pop();
    }
  }

  return {
    ...content,
    content: trimmedContent,
  };
};

const INTERACTIVE_NODES = ["image", "codeBlock"] as const;

export const hasInteractiveNode = (content: JSONContent) => {
  if (!content?.content) return false;

  for (const node of content.content) {
    if (node.type && INTERACTIVE_NODES.includes(node.type as (typeof INTERACTIVE_NODES)[number])) {
      return true;
    }

    if (node.content) {
      const html = hasInteractiveNode(node);
      if (html) {
        return true;
      }
    }
  }
  return false;
};

export const hasMarks = (
  content: JSONContent | null | undefined,
  marksToCheck: readonly string[],
) => {
  if (!content?.content) return false;

  for (const node of content.content) {
    if (node.content && hasMarks(node, marksToCheck)) return true;
    if (node.marks?.some((m) => marksToCheck.includes(m.type))) return true;
  }
  return false;
};

export const stripMarks = (content: JSONContent, marksToStrip: readonly string[]) => {
  const node: JSONContent = { ...content };

  if (node.content?.length) {
    node.content = node.content.map((child) => stripMarks(child, marksToStrip));
  }

  if (node.marks?.length) {
    const filtered = node.marks.filter((m) => !marksToStrip.includes(m.type));
    if (filtered.length) {
      node.marks = filtered;
    } else {
      delete node.marks;
    }
  }

  return node;
};
