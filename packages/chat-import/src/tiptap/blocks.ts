import type { JSONContent } from "#types";
import { paragraphNode } from "@reintersect/tiptap/isomorphic";
import { Array, Option, pipe } from "effect";

const HARD_BREAK: JSONContent = { type: "hardBreak" };

type Line = ReadonlyArray<JSONContent>;

export const groupConsecutive = <A>(
  items: ReadonlyArray<A>,
  isEquivalent: (left: A, right: A) => boolean,
) =>
  Array.match(items, {
    onEmpty: (): ReadonlyArray<Array.NonEmptyArray<A>> => [],
    onNonEmpty: (nonEmpty) => Array.groupWith(nonEmpty, isEquivalent),
  });

const splitTextLines = (node: JSONContent) => {
  if (node.type !== "text" || !node.text?.includes("\n")) return [node];

  const pieces = Array.map(node.text.split("\n"), (text) =>
    Array.filter([{ ...node, text }], () => text.length > 0),
  );

  return Array.flatten(Array.intersperse(pieces, [HARD_BREAK]));
};

const isBlankLine = (line: Line) =>
  Array.every(line, (node) => node.type === "text" && (node.text ?? "").trim().length === 0);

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

export const codeBlockNode = (text: string): JSONContent =>
  text.length === 0
    ? { type: "codeBlock", attrs: { language: null } }
    : { type: "codeBlock", attrs: { language: null }, content: [{ type: "text", text }] };

export const blockquoteNode = (paragraphs: ReadonlyArray<JSONContent>) =>
  Option.map(
    Option.liftPredicate(paragraphs, Array.isNonEmptyReadonlyArray),
    (content): JSONContent => ({ type: "blockquote", content: Array.fromIterable(content) }),
  );
