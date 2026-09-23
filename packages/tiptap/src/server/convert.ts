import type { JSONContent, TextSerializer } from "@tiptap/core";
import type { TiptapContentType } from "#isomorphic/index.ts";
import { generateText } from "@tiptap/core";
import { generateHTML } from "@tiptap/html/server";
import { Effect } from "effect";
import { NodeHtmlMarkdown } from "node-html-markdown";
import { ConvertToTextError, MarkdownConvertError } from "#errors/markdownConvert.ts";
import { getServerExtensions } from "./extensions";

const nhm = new NodeHtmlMarkdown();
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

const ASSET_MARKER_SERIALIZERS: Record<string, TextSerializer> = {
  file: ({ node }) => {
    const details = [
      node.attrs.type ?? "unknown",
      ...(node.attrs.size == null ? [] : [formatAttachmentSize(node.attrs.size)]),
    ].join(", ");

    return `[file "${markerTitle(node.attrs.title ?? "File")}" (${details})${assetSuffix(node.attrs.id)}]`;
  },
  image: ({ node }) =>
    `[image "${markerTitle(node.attrs.title ?? node.attrs.alt ?? "image")}"${assetSuffix(node.attrs.id)}]`,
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
