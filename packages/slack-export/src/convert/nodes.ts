import type { JSONContent, JSONMark } from "#types";
import {
  customEmojiAttrsOption,
  customEmojiShortcode,
  mentionAttrsOption,
  paragraphNode,
} from "@reintersect/tiptap/isomorphic";
import { Array, Option, pipe } from "effect";

const HARD_BREAK: JSONContent = { type: "hardBreak" };

const SAFE_LINK = /^(?:https?:\/\/|mailto:)/i;

const MRKDWN_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">" };

export const unescapeMrkdwn = (text: string) =>
  text.replace(/&(amp|lt|gt);/g, (entity, name: string) => MRKDWN_ENTITIES[name] ?? entity);

export const markOf = (type: "bold" | "italic" | "strike" | "code"): JSONMark => ({ type });

export const linkMark = (href: string) =>
  pipe(
    Option.some(href.trim()),
    Option.filter((value) => SAFE_LINK.test(value)),
    Option.map((value): JSONMark => ({ type: "link", attrs: { href: value } })),
  );

const normalizeMarks = (marks: ReadonlyArray<JSONMark>) => {
  const unique = Array.dedupeWith(marks, (left, right) => left.type === right.type);

  return Array.some(unique, (mark) => mark.type === "code") ? [markOf("code")] : unique;
};

export const groupConsecutive = <A>(
  items: ReadonlyArray<A>,
  isEquivalent: (left: A, right: A) => boolean,
) =>
  Array.match(items, {
    onEmpty: (): ReadonlyArray<Array.NonEmptyArray<A>> => [],
    onNonEmpty: (nonEmpty) => Array.groupWith(nonEmpty, isEquivalent),
  });

export const textNodes = (text: string, marks: ReadonlyArray<JSONMark> = []) => {
  if (text.length === 0) return [];

  const normalized = normalizeMarks(marks);
  const node: JSONContent =
    normalized.length === 0 ? { type: "text", text } : { type: "text", text, marks: normalized };

  return [node];
};

const splitTextLines = (node: JSONContent) => {
  if (node.type !== "text" || !node.text?.includes("\n")) return [node];

  const pieces = Array.map(node.text.split("\n"), (text) =>
    Array.filter([{ ...node, text }], () => text.length > 0),
  );

  return Array.flatten(Array.intersperse(pieces, [HARD_BREAK]));
};

const isBlankLine = (line: ReadonlyArray<JSONContent>) =>
  Array.every(line, (node) => node.type === "text" && (node.text ?? "").trim().length === 0);

type Line = ReadonlyArray<JSONContent>;

export const inlineToParagraphs = (inlines: ReadonlyArray<JSONContent>) => {
  const firstLine: ReadonlyArray<Line> = [[]];
  const firstGroup: ReadonlyArray<ReadonlyArray<Line>> = [[]];

  const lines = Array.reduce(Array.flatMap(inlines, splitTextLines), firstLine, (acc, node) =>
    node.type === "hardBreak"
      ? [...acc, []]
      : [...acc.slice(0, -1), [...(acc[acc.length - 1] ?? []), node]],
  );

  const groups = Array.reduce(lines, firstGroup, (acc, line) =>
    isBlankLine(line)
      ? [...acc, []]
      : [...acc.slice(0, -1), [...(acc[acc.length - 1] ?? []), line]],
  );

  return pipe(
    groups,
    Array.filter(Array.isNonEmptyReadonlyArray),
    Array.map((group) => paragraphNode(Array.flatten(Array.intersperse(group, [HARD_BREAK])))),
  );
};

const mentionPrefix = {
  person: "@",
  circle: "#",
  post: "",
  agentConversation: "",
  reintersect: "@",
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

export const codeBlockNode = (text: string): JSONContent =>
  text.length === 0
    ? { type: "codeBlock", attrs: { language: null } }
    : { type: "codeBlock", attrs: { language: null }, content: [{ type: "text", text }] };

export const blockquoteNode = (paragraphs: ReadonlyArray<JSONContent>) =>
  Option.map(
    Option.liftPredicate(paragraphs, Array.isNonEmptyReadonlyArray),
    (content): JSONContent => ({ type: "blockquote", content: Array.fromIterable(content) }),
  );
