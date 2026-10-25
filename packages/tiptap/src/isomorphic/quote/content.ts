import type { JSONContent } from "@tiptap/core";
import type { VideoMomentAttrs } from "#isomorphic/video/attrs.ts";
import { Array, Option, Record, Schema } from "effect";
import { paragraphNode, textParagraphNode } from "#isomorphic/contentBuilders.ts";
import { INTEGRATION_BLOCK, integrationBlockLines } from "#isomorphic/integrationBlock/attrs.ts";
import { pollText } from "#isomorphic/poll/attrs.ts";
import { tableRowCells } from "#isomorphic/table/grid.ts";
import { VOICE_MEMO } from "#isomorphic/voiceMemo/attrs.ts";
import {
  isQuoteNode,
  QUOTE_NODE_TYPE,
  type QuoteSource,
  QuoteSourceSchema,
  quoteNode,
} from "./attrs";

const QUOTE_MEDIA_NODE_TYPES: ReadonlySet<string> = new Set([
  "file",
  "image",
  "filePlaceholder",
  "imagePlaceholder",
  "mediaPlaceholder",
  VOICE_MEMO,
]);

const EMPTYABLE_TEXTBLOCK_TYPES: ReadonlySet<string> = new Set([
  "paragraph",
  "heading",
  "codeBlock",
]);

const isQuotedMediaNode = (node: JSONContent) => QUOTE_MEDIA_NODE_TYPES.has(node.type ?? "");

const isExcludedQuoteNode = (node: JSONContent) =>
  node.type === QUOTE_NODE_TYPE || isQuotedMediaNode(node);

const isEmptyParagraph = (node: JSONContent) =>
  node.type === "paragraph" && (node.content?.length ?? 0) === 0;

const joinLines = (lines: ReadonlyArray<ReadonlyArray<JSONContent>>) =>
  Array.flatten(
    Array.intersperse(
      Array.filter(lines, (line) => line.length > 0),
      [{ type: "hardBreak" }],
    ),
  );

const quotedTableRows = (table: JSONContent) =>
  Array.map(tableRowCells(table), (cells) =>
    paragraphNode(
      joinLines(
        Array.flatMap(cells, (cell) =>
          Array.map(cell.content ?? [], (paragraph) =>
            withoutExcludedNodes(paragraph.content ?? []),
          ),
        ),
      ),
    ),
  );

const QUOTED_TEXT_LINES: Readonly<Record<string, (attrs: unknown) => ReadonlyArray<string>>> = {
  poll: (attrs) => [pollText(attrs)],
  [INTEGRATION_BLOCK]: integrationBlockLines,
};

const quotedTextBlocks = (node: JSONContent) =>
  Option.map(Record.get(QUOTED_TEXT_LINES, node.type ?? ""), (lines) =>
    Array.map(lines(node.attrs), textParagraphNode),
  );

const withoutExcludedNodes = (nodes: readonly JSONContent[]): JSONContent[] =>
  Array.flatMap(nodes, (node) => {
    if (isExcludedQuoteNode(node)) return [];

    const quotedText = quotedTextBlocks(node);
    if (Option.isSome(quotedText)) return quotedText.value;
    if (node.type === "table") return quotedTableRows(node);
    if (!node.content) return [node];

    const content = withoutExcludedNodes(node.content);
    const emptied = node.content.length > 0 && content.length === 0;
    if (node.type === "listItem" && content.every(isEmptyParagraph)) return [];
    if (emptied && !EMPTYABLE_TEXTBLOCK_TYPES.has(node.type ?? "")) return [];

    return [{ ...node, content }];
  });

export const quoteContentBlocks = (nodes: readonly JSONContent[]) =>
  Array.filter(withoutExcludedNodes(nodes), (node) => !isEmptyParagraph(node));

const containsMediaNode = (node: JSONContent): boolean =>
  isQuotedMediaNode(node) || Array.some(node.content ?? [], containsMediaNode);

export const hasQuotedMediaNodes = (quote: JSONContent) =>
  Array.some(quote.content ?? [], containsMediaNode);

export const getQuoteNodes = (content: JSONContent | null | undefined): readonly JSONContent[] => {
  if (!content) return [];
  if (isQuoteNode(content)) return [content];

  return Array.flatMap(content.content ?? [], getQuoteNodes);
};

export const mapQuoteNodes = (
  content: JSONContent,
  map: (quote: JSONContent) => JSONContent,
): JSONContent => {
  if (isQuoteNode(content)) return map(content);
  if (!content.content) return content;

  const children = Array.map(content.content, (child) => mapQuoteNodes(child, map));
  const unchanged = Array.every(
    Array.zip(content.content, children),
    ([before, after]) => before === after,
  );

  return unchanged ? content : { ...content, content: children };
};

const decodeQuoteSource = Schema.decodeUnknownOption(QuoteSourceSchema);

export const getQuoteSources = (
  ...contents: ReadonlyArray<JSONContent | null | undefined>
): readonly QuoteSource[] =>
  Array.dedupeWith(
    Array.flatMap(contents, (content) =>
      Array.filterMap(getQuoteNodes(content), (quote) => decodeQuoteSource(quote.attrs?.source)),
    ),
    (left, right) => left.kind === right.kind && left.id === right.id,
  );

interface VideoQuoteNodeOptions extends VideoMomentAttrs {
  readonly text: string;
}

export const makeVideoQuoteNode = ({ assetId, timeMs, label, text }: VideoQuoteNodeOptions) =>
  quoteNode({
    source: { kind: "video", id: assetId, timeMs, label },
    anchor: { exact: text, prefix: "", suffix: "", start: 0 },
    content: [textParagraphNode(text)],
  });
