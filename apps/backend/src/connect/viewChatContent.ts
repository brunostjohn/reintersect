import type { JSONContent } from "@tiptap/core";
import {
  documentNode,
  paragraphNode,
  plainTextFromContent,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Effect, Option, Predicate, pipe, String } from "effect";

const UPLOAD_NODE_TYPES: ReadonlyArray<unknown> = ["image", "file", "video"];

const SENTENCE_END = /[.!?…]\s/gu;

const TRAILING_BREAK = /[\s.,;:!?…-]+$/u;

const ELLIPSIS = "…";

const isUpload = (node: JSONContent) =>
  Array.contains(UPLOAD_NODE_TYPES, node.type) && Predicate.isString(node.attrs?.id);

export const withoutUploads = (node: JSONContent): JSONContent =>
  Option.match(Option.fromNullable(node.content), {
    onNone: () => node,
    onSome: (children) => ({
      ...node,
      content: Array.filterMap(children, (child) =>
        isUpload(child) ? Option.none() : Option.some(withoutUploads(child)),
      ),
    }),
  });

const isBlankParagraph = (node: JSONContent) =>
  node.type === "paragraph" && String.isEmpty(plainTextFromContent(node));

export const isGifDocument = (document: JSONContent) =>
  Array.match(
    Array.filter(document.content ?? [], (node) => !isBlankParagraph(node)),
    {
      onEmpty: () => false,
      onNonEmpty: ([only, ...rest]) =>
        rest.length === 0 && only.type === "image" && !isUpload(only),
    },
  );

const uploadNodes = (node: JSONContent): ReadonlyArray<JSONContent> =>
  isUpload(node) ? [node] : Array.flatMap(node.content ?? [], uploadNodes);

const plainDocument = (document: JSONContent) => {
  const text = plainTextFromContent(withoutUploads(document));

  return documentNode([
    paragraphNode(String.isEmpty(text) ? [] : [textNode(text)]),
    ...uploadNodes(document),
  ]);
};

export const renderableDocument = (document: JSONContent) =>
  convertToPlainText("comments", document).pipe(
    Effect.as(document),
    Effect.catchTag("ConvertToTextError", () => Effect.succeed(plainDocument(document))),
  );

const lastSentenceEnd = (text: string) =>
  pipe(
    Array.fromIterable(text.matchAll(SENTENCE_END)),
    Array.last,
    Option.map((match) => match.index + 1),
  );

const atWordBoundary = (cut: string) => {
  const space = cut.lastIndexOf(" ");

  return space > cut.length / 2 ? cut.slice(0, space) : cut;
};

export const clipText = (text: string, maxLength: number) => {
  if (text.length <= maxLength) return text;

  const cut = text.slice(0, maxLength);
  const sentenceEnd = Option.filter(lastSentenceEnd(cut), (end) => end > maxLength / 2);

  return Option.match(sentenceEnd, {
    onSome: (end) => cut.slice(0, end),
    onNone: () => `${atWordBoundary(cut).replace(TRAILING_BREAK, "")}${ELLIPSIS}`,
  });
};

export interface ViewTextOptions {
  readonly document: JSONContent;
  readonly maxLength: number;
}

export const viewText = ({ document, maxLength }: ViewTextOptions) =>
  clipText(plainTextFromContent(withoutUploads(document)), maxLength);
