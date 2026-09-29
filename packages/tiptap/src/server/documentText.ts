import type { JSONContent } from "@tiptap/core";
import type { TextMatch, TextNodeTransform, TextSegment } from "./types";
import { Array, pipe } from "effect";

interface FlatMapDocumentTextOptions {
  readonly document: JSONContent;
  readonly transform: TextNodeTransform;
}

interface MapDocumentTextOptions {
  readonly document: JSONContent;
  readonly transform: (text: string) => string;
}

interface SplitState<A> {
  readonly cursor: number;
  readonly segments: ReadonlyArray<TextSegment<A>>;
}

const textSegment = <A>(text: string): ReadonlyArray<TextSegment<A>> =>
  text.length === 0 ? [] : [{ kind: "text", text }];

export const splitTextAtMatches = <A>(text: string, matches: ReadonlyArray<TextMatch<A>>) => {
  const initial: SplitState<A> = { cursor: 0, segments: [] };
  const state = Array.reduce(matches, initial, (current, match) => ({
    cursor: match.index + match.length,
    segments: pipe(
      current.segments,
      Array.appendAll(textSegment<A>(text.slice(current.cursor, match.index))),
      Array.append<TextSegment<A>>({ kind: "match", value: match.value }),
    ),
  }));

  return pipe(state.segments, Array.appendAll(textSegment<A>(text.slice(state.cursor))));
};

export const textNodeWith = (node: JSONContent, text: string): ReadonlyArray<JSONContent> =>
  text.length === 0 ? [] : [{ ...node, text }];

export const hasMark = (node: JSONContent, type: string) =>
  Array.some(node.marks ?? [], (mark) => mark.type === type);

const flatMapChild = (node: JSONContent, transform: TextNodeTransform) => {
  if (node.type !== "text" || node.text === undefined) {
    return [flatMapDocumentText({ document: node, transform })];
  }

  if (hasMark(node, "code")) return [node];

  return transform(node, node.text);
};

export const flatMapDocumentText = ({
  document,
  transform,
}: FlatMapDocumentTextOptions): JSONContent =>
  document.type === "codeBlock" || document.content === undefined
    ? document
    : {
        ...document,
        content: Array.flatMap(document.content, (child) => flatMapChild(child, transform)),
      };

export const mapDocumentText = ({ document, transform }: MapDocumentTextOptions) =>
  flatMapDocumentText({ document, transform: (node, text) => textNodeWith(node, transform(text)) });
