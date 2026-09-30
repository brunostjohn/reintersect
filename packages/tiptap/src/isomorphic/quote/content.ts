import type { JSONContent } from "@tiptap/core";
import type { VideoMomentAttrs } from "#isomorphic/video/attrs.ts";
import { Array, Option, Schema } from "effect";
import { textParagraphNode } from "#isomorphic/contentBuilders.ts";
import { pollText } from "#isomorphic/poll/attrs.ts";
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

const withoutExcludedNodes = (nodes: readonly JSONContent[]): JSONContent[] =>
  Array.filterMap(nodes, (node) => {
    if (isExcludedQuoteNode(node)) return Option.none();
    if (node.type === "poll") return Option.some(textParagraphNode(pollText(node.attrs)));
    if (!node.content) return Option.some(node);

    const content = withoutExcludedNodes(node.content);
    const emptied = node.content.length > 0 && content.length === 0;
    if (node.type === "listItem" && content.every(isEmptyParagraph)) return Option.none();
    if (emptied && !EMPTYABLE_TEXTBLOCK_TYPES.has(node.type ?? "")) return Option.none();

    return Option.some({ ...node, content });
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
