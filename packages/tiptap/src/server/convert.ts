import type { JSONContent, TextSerializer } from "@tiptap/core";
import type { TranslatorConfigFactory } from "node-html-markdown";
import type { TiptapContentType } from "#isomorphic/index.ts";
import { formatVideoTimestamp } from "@reintersect/effect/schema";
import { generateText } from "@tiptap/core";
import { generateHTML } from "@tiptap/html/server";
import { Effect, Option, pipe } from "effect";
import { NodeHtmlMarkdown } from "node-html-markdown";
import { ConvertToTextError, MarkdownConvertError } from "#errors/markdownConvert.ts";
import { customEmojiShortcode } from "#isomorphic/index.ts";
import { getServerExtensions } from "./extensions";

const customEmojiSpanTranslator: TranslatorConfigFactory = ({ node }) =>
  pipe(
    Option.fromNullable(node.getAttribute("data-name")),
    Option.filter(() => node.getAttribute("data-type") === "customEmoji"),
    Option.match({
      onNone: () => ({}),
      onSome: (name) => ({ content: customEmojiShortcode(name), noEscape: true }),
    }),
  );

const nhm = new NodeHtmlMarkdown({}, { span: customEmojiSpanTranslator });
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

export const convertToMarkdown = Effect.fn("convertToMarkdown")(function* (
  type: TiptapContentType,
  content: JSONContent,
) {
  return yield* Effect.try({
    try: () => nhm.translate(generateHTML(content, getServerExtensions({ type }))),
    catch: (e) =>
      new MarkdownConvertError({ message: "Failed to convert to markdown", originalError: e }),
  });
});

export const convertToPlainText = Effect.fn("convertToPlainText")(function* (
  type: TiptapContentType,
  content: JSONContent,
  options: { readonly assetMarkers?: boolean } = {},
) {
  return yield* Effect.try({
    try: () =>
      generateText(content, getServerExtensions({ type }), {
        blockSeparator: BLOCK_SEPARATOR,
        textSerializers: options.assetMarkers ? ASSET_MARKER_SERIALIZERS : {},
      })
        .replace(/\n{3,}/g, BLOCK_SEPARATOR)
        .trim(),
    catch: (e) =>
      new ConvertToTextError({ message: "Failed to convert to text", originalError: e }),
  });
});
