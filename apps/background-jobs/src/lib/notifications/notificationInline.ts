import type { JSONContent } from "@tiptap/core";
import type { NotificationLineBreaks } from "./types";
import {
  ExternalReferenceAttrsSchema,
  externalReferenceLabel,
  TABLE_TEXT_CELL_SEPARATOR,
  tableRowCells,
  VOICE_MEMO,
  voiceMemoAttrsOption,
  voiceMemoText,
} from "@reintersect/tiptap/isomorphic";
import { Array, HashSet, Option, pipe, Schema } from "effect";

interface InlineNotificationNodesOptions {
  readonly lineBreaks: NotificationLineBreaks;
}

interface TruncationState {
  readonly nodes: ReadonlyArray<JSONContent>;
  readonly remaining: number;
  readonly truncated: boolean;
}

const LINE_BREAK: JSONContent = { type: "hardBreak" };
const CELL_SEPARATOR: JSONContent = { type: "text", text: TABLE_TEXT_CELL_SEPARATOR };
const ELLIPSIS = "…";
const INLINE_ATOM_TYPES = HashSet.fromIterable<string>(["customEmoji", "emoji", "mention"]);
const NO_INLINE_NODES: ReadonlyArray<JSONContent> = [];
const WHITESPACE_RUN = /\s+/gu;
const GRAPHEME_SEGMENTER = new Intl.Segmenter(undefined, { granularity: "grapheme" });

const decodeExternalReferenceAttrs = Schema.decodeUnknownOption(ExternalReferenceAttrsSchema);

const textNode = (text: string): JSONContent => ({ type: "text", text });

const isText = (node: JSONContent) => node.type === "text";

const isLineBreak = (node: JSONContent) => node.type === "hardBreak";

const isNonEmpty = (node: JSONContent) => !isText(node) || (node.text ?? "") !== "";

const externalReferenceNodes = (attrs: unknown) =>
  pipe(
    decodeExternalReferenceAttrs(attrs),
    Option.match({
      onNone: () => [],
      onSome: (reference) => [textNode(externalReferenceLabel(reference))],
    }),
  );

const voiceMemoNodes = (attrs: unknown) =>
  Option.match(voiceMemoAttrsOption(attrs), {
    onNone: () => NO_INLINE_NODES,
    onSome: (memo) => [LINE_BREAK, textNode(voiceMemoText(memo)), LINE_BREAK],
  });

const cellNodes = (cell: JSONContent) =>
  Array.map(flattenNode(cell), (node) => (isLineBreak(node) ? textNode(" ") : node));

const tableNodes = (table: JSONContent) =>
  pipe(
    tableRowCells(table),
    Array.map((cells) =>
      Array.flatten(Array.intersperse(Array.map(cells, cellNodes), [CELL_SEPARATOR])),
    ),
    Array.intersperse([LINE_BREAK]),
    Array.flatten,
    (rows) => [LINE_BREAK, ...rows, LINE_BREAK],
  );

const flattenNode = (node: JSONContent): ReadonlyArray<JSONContent> => {
  if (node.type === "text") return [textNode((node.text ?? "").replace(WHITESPACE_RUN, " "))];
  if (node.type === "hardBreak") return [LINE_BREAK];
  if (node.type === "externalReference") return externalReferenceNodes(node.attrs);
  if (node.type === VOICE_MEMO) return voiceMemoNodes(node.attrs);
  if (node.type === "table") return tableNodes(node);
  if (HashSet.has(INLINE_ATOM_TYPES, node.type ?? ""))
    return [{ type: node.type, attrs: node.attrs }];
  if (node.content === undefined) return [];

  return [LINE_BREAK, ...Array.flatMap(node.content, flattenNode), LINE_BREAK];
};

const appendNode = (nodes: ReadonlyArray<JSONContent>, node: JSONContent) =>
  pipe(
    Array.last(nodes),
    Option.match({
      onNone: () => Array.append(nodes, node),
      onSome: (last) => {
        if (isLineBreak(last) && isLineBreak(node)) return nodes;
        if (!(isText(last) && isText(node))) return Array.append(nodes, node);

        const merged = `${last.text ?? ""}${node.text ?? ""}`.replace(WHITESPACE_RUN, " ");

        return Array.append(Array.dropRight(nodes, 1), textNode(merged));
      },
    }),
  );

const mergeAdjacent = (nodes: ReadonlyArray<JSONContent>) =>
  Array.reduce(nodes, NO_INLINE_NODES, appendNode);

const isBoundaryAt = (nodes: ReadonlyArray<JSONContent>, index: number) =>
  Option.match(Array.get(nodes, index), { onNone: () => true, onSome: isLineBreak });

const trimAtBoundaries = (nodes: ReadonlyArray<JSONContent>) =>
  Array.map(nodes, (node, index) => {
    if (!isText(node)) return node;

    const text = node.text ?? "";
    const leading = isBoundaryAt(nodes, index - 1) ? text.trimStart() : text;

    return textNode(isBoundaryAt(nodes, index + 1) ? leading.trimEnd() : leading);
  });

const withoutEdgeBreaks = (nodes: ReadonlyArray<JSONContent>) =>
  pipe(
    nodes,
    Array.dropWhile(isLineBreak),
    Array.reverse,
    Array.dropWhile(isLineBreak),
    Array.reverse,
  );

const normalizeInline = (nodes: ReadonlyArray<JSONContent>) =>
  pipe(
    mergeAdjacent(nodes),
    trimAtBoundaries,
    Array.filter(isNonEmpty),
    mergeAdjacent,
    withoutEdgeBreaks,
  );

export const inlineNotificationNodes = (
  document: JSONContent,
  { lineBreaks }: InlineNotificationNodesOptions,
) =>
  pipe(
    flattenNode(document),
    Array.map((node) => (lineBreaks === "collapse" && isLineBreak(node) ? textNode(" ") : node)),
    normalizeInline,
  );

const graphemes = (text: string) =>
  Array.map(Array.fromIterable(GRAPHEME_SEGMENTER.segment(text)), ({ segment }) => segment);

const inlineLength = (node: JSONContent) => (isText(node) ? graphemes(node.text ?? "").length : 1);

const keepWithinBudget = (state: TruncationState, node: JSONContent): TruncationState => {
  if (state.truncated) return state;

  const length = inlineLength(node);
  if (length <= state.remaining) {
    return {
      nodes: Array.append(state.nodes, node),
      remaining: state.remaining - length,
      truncated: false,
    };
  }
  if (!isText(node) || state.remaining === 0) return { ...state, truncated: true };

  const kept = pipe(graphemes(node.text ?? ""), Array.take(state.remaining), Array.join(""));

  return { nodes: Array.append(state.nodes, textNode(kept)), remaining: 0, truncated: true };
};

export const truncateInline = (nodes: ReadonlyArray<JSONContent>, maxLength: number) => {
  const initial: TruncationState = {
    nodes: NO_INLINE_NODES,
    remaining: maxLength,
    truncated: false,
  };
  const { nodes: kept, truncated } = Array.reduce(nodes, initial, keepWithinBudget);
  if (!truncated) return kept;

  return pipe(normalizeInline(kept), Array.append(textNode(ELLIPSIS)), mergeAdjacent);
};
