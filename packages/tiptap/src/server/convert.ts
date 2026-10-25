import type { JSONContent, TextSerializer } from "@tiptap/core";
import type { TranslatorConfigFactory } from "node-html-markdown";
import type { TiptapContentType } from "#isomorphic/index.ts";
import { formatVideoTimestamp } from "@reintersect/effect/schema";
import { generateText } from "@tiptap/core";
import { generateHTML } from "@tiptap/html/server";
import { Array, Effect, type HashMap, Number, Option, pipe } from "effect";
import { NodeHtmlMarkdown } from "node-html-markdown";
import { ConvertToTextError, MarkdownConvertError } from "#errors/markdownConvert.ts";
import { customEmojiShortcode, tableToMarkdown, VOICE_MEMO } from "#isomorphic/index.ts";
import { getServerExtensions } from "./extensions";

type TranslatorNode = Parameters<TranslatorConfigFactory>[0]["node"];

type ParsedElement = Exclude<TranslatorNode, HTMLElement>;

interface HtmlTableCell {
  readonly innerHTML: string;
  getAttribute: (name: string) => string | undefined;
}

const customEmojiSpanTranslator: TranslatorConfigFactory = ({ node }) =>
  pipe(
    Option.fromNullable(node.getAttribute("data-name")),
    Option.filter(() => node.getAttribute("data-type") === "customEmoji"),
    Option.match({
      onNone: () => ({}),
      onSome: (name) => ({ content: customEmojiShortcode(name), noEscape: true }),
    }),
  );

const voiceMemoDivTranslator: TranslatorConfigFactory = ({ node }) =>
  node.getAttribute("data-type") === VOICE_MEMO ? { noEscape: true } : {};

const cellMarkdown = new NodeHtmlMarkdown({}, { span: customEmojiSpanTranslator });

const TABLE_CELL_ALIGN = /text-align:\s*(left|center|right)/u;

const isParsedElement = (node: TranslatorNode): node is ParsedElement => "rawTagName" in node;

const spanAttribute = (cell: HtmlTableCell, name: string) =>
  pipe(
    Option.fromNullable(cell.getAttribute(name)),
    Option.flatMap(Number.parse),
    Option.getOrNull,
  );

const tableCellNode = (cell: HtmlTableCell) => ({
  type: "tableCell",
  attrs: {
    colspan: spanAttribute(cell, "colspan"),
    rowspan: spanAttribute(cell, "rowspan"),
    align: TABLE_CELL_ALIGN.exec(cell.getAttribute("style") ?? "")?.[1] ?? null,
  },
  content: [{ type: "text", text: cellMarkdown.translate(cell.innerHTML) }],
});

const tableTranslator: TranslatorConfigFactory = ({ node }) =>
  Option.match(Option.liftPredicate(node, isParsedElement), {
    onNone: () => ({}),
    onSome: (table) => ({
      content: tableToMarkdown(
        {
          type: "table",
          content: Array.map(table.querySelectorAll("tr"), (row) => ({
            type: "tableRow",
            content: Array.map(row.querySelectorAll("th, td"), tableCellNode),
          })),
        },
        (cellMarkdownNode) => cellMarkdownNode.text ?? "",
      ),
      noEscape: true,
      recurse: false,
      surroundingNewlines: 2,
    }),
  });

const nhm = new NodeHtmlMarkdown(
  {},
  { span: customEmojiSpanTranslator, table: tableTranslator, div: voiceMemoDivTranslator },
);
const BLOCK_SEPARATOR = "\n\n";
const BYTES_PER_KB = 1024;
const BYTES_PER_MB = BYTES_PER_KB * 1024;

const formatAttachmentSize = (bytes: number) => {
  if (bytes >= BYTES_PER_MB) {
    return `${(bytes / BYTES_PER_MB).toFixed(1)} MB`;
  }

  if (bytes >= BYTES_PER_KB) {
    return `${(bytes / BYTES_PER_KB).toFixed(1)} KB`;
  }

  return `${bytes} B`;
};

const assetSuffix = (id: string | null | undefined) => (id == null ? "" : ` asset:${id}`);

const markerTitle = (title: string) => title.replaceAll('"', "'");

const videoDurationPart = (durationMs: number | null | undefined) =>
  durationMs == null ? "" : ` (${formatVideoTimestamp(durationMs)})`;

const momentLabelPart = (label: string | null | undefined) =>
  label ? ` "${markerTitle(label)}"` : "";

const fileMarkerDetails = (type: string | null | undefined, size: number | null | undefined) =>
  [type ?? "unknown", ...(size == null ? [] : [formatAttachmentSize(size)])].join(", ");

export interface AssetMarkerOptions {
  readonly durationMs?: number | null;
  readonly id: string | null | undefined;
  readonly kind: "file" | "image" | "video";
  readonly size?: number | null;
  readonly title: string | null | undefined;
  readonly type?: string | null;
}

export const assetMarker = ({ durationMs, id, kind, size, title, type }: AssetMarkerOptions) => {
  if (kind === "image") return `[image "${markerTitle(title ?? "image")}"${assetSuffix(id)}]`;

  if (kind === "video") {
    return `[video "${markerTitle(title || "Video")}"${videoDurationPart(durationMs)}${assetSuffix(id)}]`;
  }

  return `[file "${markerTitle(title ?? "File")}" (${fileMarkerDetails(type, size)})${assetSuffix(id)}]`;
};

const ASSET_MARKER_SERIALIZERS: Record<string, TextSerializer> = {
  file: ({ node }) =>
    assetMarker({
      id: node.attrs.id,
      kind: "file",
      size: node.attrs.size,
      title: node.attrs.title,
      type: node.attrs.type,
    }),
  image: ({ node }) =>
    assetMarker({ id: node.attrs.id, kind: "image", title: node.attrs.title ?? node.attrs.alt }),
  video: ({ node }) =>
    assetMarker({
      durationMs: node.attrs.durationMs,
      id: node.attrs.id,
      kind: "video",
      title: node.attrs.title,
    }),
  videoMoment: ({ node }) =>
    `[moment ${formatVideoTimestamp(node.attrs.timeMs)}${momentLabelPart(node.attrs.label)}${assetSuffix(node.attrs.assetId)}]`,
};

export interface ConvertOptions {
  readonly integrationBlocks?: HashMap.HashMap<string, string>;
  readonly voiceMemos?: HashMap.HashMap<string, string>;
}

export interface ConvertToPlainTextOptions extends ConvertOptions {
  readonly assetMarkers?: boolean;
}

export const convertToMarkdown = Effect.fn("convertToMarkdown")(function* (
  type: TiptapContentType,
  content: JSONContent,
  { integrationBlocks, voiceMemos }: ConvertOptions = {},
) {
  return yield* Effect.try({
    try: () =>
      nhm.translate(
        generateHTML(content, getServerExtensions({ type, integrationBlocks, voiceMemos })),
      ),
    catch: (e) =>
      new MarkdownConvertError({ message: "Failed to convert to markdown", originalError: e }),
  });
});

export const convertToPlainText = Effect.fn("convertToPlainText")(function* (
  type: TiptapContentType,
  content: JSONContent,
  { assetMarkers, integrationBlocks, voiceMemos }: ConvertToPlainTextOptions = {},
) {
  return yield* Effect.try({
    try: () =>
      generateText(content, getServerExtensions({ type, integrationBlocks, voiceMemos }), {
        blockSeparator: BLOCK_SEPARATOR,
        textSerializers: assetMarkers ? ASSET_MARKER_SERIALIZERS : {},
      })
        .replace(/\n{3,}/g, BLOCK_SEPARATOR)
        .trim(),
    catch: (e) =>
      new ConvertToTextError({ message: "Failed to convert to text", originalError: e }),
  });
});
