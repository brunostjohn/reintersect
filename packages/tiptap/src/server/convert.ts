import type { JSONContent } from "@tiptap/core";
import type { TiptapContentType } from "#isomorphic/index.ts";
import { generateText } from "@tiptap/core";
import { generateHTML } from "@tiptap/html/server";
import { Effect } from "effect";
import { NodeHtmlMarkdown } from "node-html-markdown";
import { ConvertToTextError, MarkdownConvertError } from "#errors/markdownConvert.ts";
import { getServerExtensions } from "./extensions";

const nhm = new NodeHtmlMarkdown();
const BLOCK_SEPARATOR = "\n\n";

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
) {
  return yield* Effect.try({
    try: () =>
      generateText(content, getServerExtensions({ type }), { blockSeparator: BLOCK_SEPARATOR })
        .replace(/\n{3,}/g, BLOCK_SEPARATOR)
        .trim(),
    catch: (e) =>
      new ConvertToTextError({ message: "Failed to convert to text", originalError: e }),
  });
});
