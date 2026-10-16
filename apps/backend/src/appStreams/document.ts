import type { ReintersectDocument } from "@reintersect/api";
import type { DocumentNodeOccurrence } from "#public/types";
import type { AppStreamDocumentType, PrepareStreamDocumentOptions } from "./types";
import { STREAM_UNSUPPORTED_NODE_TYPES } from "@reintersect/api";
import {
  documentNode,
  getContentStatus,
  INTEGRATION_BLOCK,
  paragraphNode,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { TiptapContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import {
  getServerExtensions,
  MAX_MARKDOWN_CHARS,
  markdownToDocument,
  normalizeDocumentEmojis,
} from "@reintersect/tiptap/server";
import { getSchema } from "@tiptap/core";
import { Array, Effect, HashSet, pipe, Schema, String } from "effect";
import { inspectEmoji, inspectNodeLinks } from "#public/documentInspection";
import { collectDocumentNodes } from "#public/documentTraversal";
import { AppStreamInvalidPayloadError } from "./errors";
import { AppStreamEventBody } from "./types";

const UNSUPPORTED_NODE_TYPES = HashSet.fromIterable<string>([
  ...STREAM_UNSUPPORTED_NODE_TYPES,
  "poll",
  INTEGRATION_BLOCK,
]);

const DOCUMENT_SCHEMAS = {
  posts: getSchema(getServerExtensions({ type: "posts" })),
  comments: getSchema(getServerExtensions({ type: "comments" })),
};

const TRUNCATION_MARKER = "…";
const PARAGRAPH_BREAK = /\n\s*\n/;
const HARD_BREAK = { type: "hardBreak" };

const invalidDocument = () => new AppStreamInvalidPayloadError({ reason: "invalid-document" });

const inspectNode = Effect.fn("appStreams.document.inspectNode")(function* (
  occurrence: DocumentNodeOccurrence,
) {
  const { type } = occurrence.node;

  if (typeof type === "string" && HashSet.has(UNSUPPORTED_NODE_TYPES, type)) {
    return yield* new AppStreamInvalidPayloadError({ reason: "unsupported-node" });
  }

  yield* inspectNodeLinks(occurrence);

  if (type === "emoji") yield* inspectEmoji(occurrence);
});

const prepareDocument = Effect.fn("appStreams.document.prepareDocument")(function* (
  document: ReintersectDocument,
  type: AppStreamDocumentType,
) {
  yield* Effect.forEach(collectDocumentNodes(document), inspectNode, { discard: true }).pipe(
    Effect.catchTags({
      ReintersectApiInvalidDocumentError: () => Effect.fail(invalidDocument()),
      ReintersectApiInvalidEmojiNameError: () => Effect.fail(invalidDocument()),
      ReintersectApiUnsafeLinkError: () => Effect.fail(invalidDocument()),
    }),
  );

  const normalized = normalizeDocumentEmojis(document);

  if (getContentStatus(normalized).isEmpty) {
    return yield* new AppStreamInvalidPayloadError({ reason: "empty" });
  }

  const content = yield* Schema.decodeUnknown(TiptapContentSchema)(normalized).pipe(
    Effect.catchTag("ParseError", () => Effect.fail(invalidDocument())),
  );

  yield* Effect.try({
    try: () => DOCUMENT_SCHEMAS[type].nodeFromJSON(content).check(),
    catch: invalidDocument,
  });

  return content;
});

const truncateMarkdown = (markdown: string) =>
  markdown.length > MAX_MARKDOWN_CHARS
    ? `${markdown.slice(0, MAX_MARKDOWN_CHARS - 1).replace(/[\uD800-\uDBFF]$/, "")}${TRUNCATION_MARKER}`
    : markdown;

const plainTextDocument = (markdown: string) =>
  documentNode(
    pipe(
      markdown.split(PARAGRAPH_BREAK),
      Array.map((paragraph) =>
        pipe(
          paragraph.split("\n"),
          Array.map(String.trimEnd),
          Array.filter(String.isNonEmpty),
          Array.map((line) => textNode(line)),
        ),
      ),
      Array.filter(Array.isNonEmptyArray),
      Array.map((lines) => paragraphNode(Array.intersperse(lines, HARD_BREAK))),
    ),
  );

const prepareMarkdown = Effect.fn("appStreams.document.prepareMarkdown")(function* (
  markdown: string,
  type: AppStreamDocumentType,
) {
  const truncated = truncateMarkdown(markdown);

  return yield* markdownToDocument({ markdown: truncated, type }).pipe(
    Effect.catchTag("MarkdownDocumentError", ({ reason }) =>
      reason === "empty"
        ? Effect.fail(new AppStreamInvalidPayloadError({ reason }))
        : Effect.succeed(plainTextDocument(truncated)),
    ),
  );
});

export const prepareStreamDocument = ({ body, type }: PrepareStreamDocumentOptions) =>
  AppStreamEventBody.$match(body, {
    Markdown: ({ markdown }) => prepareMarkdown(markdown, type),
    Document: ({ document }) => prepareDocument(document, type),
  });
