import type { JSONContent } from "@tiptap/core";
import { Array } from "effect";

interface DetailsNodeOptions {
  content: ReadonlyArray<JSONContent>;
  open?: boolean;
  title: string;
}

export const documentNode = (content: ReadonlyArray<JSONContent> = []): JSONContent => ({
  type: "doc",
  content: Array.fromIterable(content),
});

export const textNode = (text: string): JSONContent => ({ type: "text", text });

export const paragraphNode = (content: ReadonlyArray<JSONContent> = []): JSONContent => ({
  type: "paragraph",
  content: Array.fromIterable(content),
});

export const textParagraphNode = (text: string): JSONContent => paragraphNode([textNode(text)]);

export const textDocument = (paragraphs: string | ReadonlyArray<string>): JSONContent =>
  documentNode(Array.map(Array.ensure(paragraphs), textParagraphNode));

export const bulletListNode = (items: ReadonlyArray<ReadonlyArray<JSONContent>>): JSONContent => ({
  type: "bulletList",
  content: Array.map(items, (content) => ({
    type: "listItem",
    content: [paragraphNode(content)],
  })),
});

export const detailsNode = ({ title, content, open = false }: DetailsNodeOptions): JSONContent => ({
  type: "details",
  attrs: { open },
  content: [
    { type: "detailsSummary", content: [textNode(title)] },
    { type: "detailsContent", content: Array.fromIterable(content) },
  ],
});
