import type { JSONContent } from "@tiptap/core";
import {
  getPreferredImageDimensions,
  MAX_IMAGE_HEIGHT,
  MAX_IMAGE_WIDTH,
} from "@reintersect/tiptap/isomorphic";
import { blockGap } from "@reintersect/tiptap/react-native/blockSpacing";
import { Array, Number as Num } from "effect";
import { CHAT_SIZE } from "./chatSize";

export const charsPerLine = (width: number, charPx: number) =>
  Math.max(8, Math.floor(width / charPx));

export const runLines = (run: number, perLine: number) => Math.max(1, Math.ceil(run / perLine));

const inlineLength = (node: JSONContent): number => {
  if (node.type === "text") return node.text?.length ?? 0;
  if (node.type === "mention") return String(node.attrs?.text ?? node.attrs?.id ?? "").length + 1;
  if (node.type === "emoji" || node.type === "customEmoji") return 2;

  return Num.sumAll(Array.map(node.content ?? [], inlineLength));
};

const textLines = (node: JSONContent, width: number) => {
  const perLine = charsPerLine(width, CHAT_SIZE.charPx);
  const tally = Array.reduce(node.content ?? [], { lines: 0, run: 0 }, (current, child) =>
    child.type === "hardBreak"
      ? { lines: current.lines + runLines(current.run, perLine), run: 0 }
      : { ...current, run: current.run + inlineLength(child) },
  );

  return tally.lines + runLines(tally.run, perLine);
};

const imageHeight = (node: JSONContent, width: number) => {
  const attrWidth = Number(node.attrs?.width);
  const attrHeight = Number(node.attrs?.height);
  const { aspectRatio, preferredWidth } = getPreferredImageDimensions(
    attrWidth > 0 && attrHeight > 0
      ? { width: attrWidth, height: attrHeight }
      : { width: MAX_IMAGE_WIDTH, height: MAX_IMAGE_HEIGHT },
  );

  return Math.min(preferredWidth, width) / aspectRatio + 2 * CHAT_SIZE.imageMargin;
};

const codeHeight = (node: JSONContent) => {
  const source = Array.map(node.content ?? [], ({ text }) => text ?? "").join("");

  return source.split("\n").length * CHAT_SIZE.codeLine + CHAT_SIZE.codePadding;
};

const blocksHeight = (parent: JSONContent, width: number): number =>
  Num.sumAll(
    Array.map(parent.content ?? [], (node) => blockHeight(node, width) + blockGap(parent, node)),
  );

const listHeight = (node: JSONContent, width: number) => {
  const items = node.content ?? [];
  const inner = Math.max(0, width - CHAT_SIZE.listIndent);

  return (
    Num.sumAll(Array.map(items, (item) => blocksHeight(item, inner))) +
    Math.max(0, items.length - 1) * CHAT_SIZE.listItemGap
  );
};

const BLOCK_HEIGHTS: Readonly<Record<string, (node: JSONContent, width: number) => number>> = {
  paragraph: (node, width) => textLines(node, width) * CHAT_SIZE.bodyLine,
  heading: (node, width) => textLines(node, width) * CHAT_SIZE.headingLine,
  image: imageHeight,
  imagePlaceholder: imageHeight,
  bulletList: listHeight,
  orderedList: listHeight,
  taskList: listHeight,
  blockquote: (node, width) => blocksHeight(node, Math.max(0, width - CHAT_SIZE.quoteInset)),
  codeBlock: codeHeight,
  horizontalRule: () => CHAT_SIZE.rule,
};

const blockHeight = (node: JSONContent, width: number): number =>
  (BLOCK_HEIGHTS[node.type ?? ""] ?? (() => CHAT_SIZE.card))(node, width);

const bodyCache = new WeakMap<JSONContent, { readonly width: number; readonly height: number }>();

export const chatBodyHeight = (content: JSONContent, width: number) => {
  const cached = bodyCache.get(content);
  if (cached !== undefined && cached.width === width) return cached.height;

  const height = blocksHeight(content, width);
  bodyCache.set(content, { width, height });

  return height;
};
