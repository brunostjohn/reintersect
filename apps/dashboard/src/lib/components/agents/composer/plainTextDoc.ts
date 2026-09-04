import type { JSONContent } from "@tiptap/core";

export const plainTextParagraph = (text: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

export const plainTextDoc = (text: string): JSONContent => ({
  type: "doc",
  content: [plainTextParagraph(text)],
});
