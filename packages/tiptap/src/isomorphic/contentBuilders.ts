import type { JSONContent } from "@tiptap/core";
import { Array } from "effect";

interface DetailsNodeOptions {
  content: ReadonlyArray<JSONContent>;
  open?: boolean;
  title: string;
}

type HeadingLevel = 1 | 2 | 3;
type JSONMark = NonNullable<JSONContent["marks"]>[number];

export const documentNode = (content: ReadonlyArray<JSONContent> = []): JSONContent => ({
  type: "doc",
  content: Array.fromIterable(content),
});

export const textNode = (text: string, marks?: ReadonlyArray<JSONMark>): JSONContent =>
  marks === undefined
    ? { type: "text", text }
    : { type: "text", text, marks: Array.fromIterable(marks) };

export const headingNode = (
  level: HeadingLevel,
  content: ReadonlyArray<JSONContent>,
): JSONContent => ({
  type: "heading",
  attrs: { level },
  content: Array.fromIterable(content),
});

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
