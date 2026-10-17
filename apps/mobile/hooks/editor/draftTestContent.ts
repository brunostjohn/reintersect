import type { JSONContent } from "@tiptap/core";

const hasContent = (node: JSONContent): boolean =>
  (node.type === "text" && (node.text ?? "").trim() !== "") ||
  node.type === "mention" ||
  node.type === "emoji" ||
  (node.content ?? []).some(hasContent);

export const isEmptyContentMock = (content: JSONContent | null | undefined) =>
  !(content?.content ?? []).some(hasContent);

export const textDoc = (text: string): JSONContent => ({
  type: "doc",
  content:
    text === ""
      ? [{ type: "paragraph" }]
      : [{ type: "paragraph", content: [{ type: "text", text }] }],
});
