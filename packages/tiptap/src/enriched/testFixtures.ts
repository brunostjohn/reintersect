import type { JSONContent } from "@tiptap/core";

export const doc = (...content: JSONContent[]): JSONContent => ({ content, type: "doc" });

export const p = (...content: JSONContent[]): JSONContent =>
  content.length ? { content, type: "paragraph" } : { type: "paragraph" };

export const text = (value: string, ...markTypes: string[]): JSONContent =>
  markTypes.length
    ? { marks: markTypes.map((type) => ({ type })), text: value, type: "text" }
    : { text: value, type: "text" };

export const linked = (value: string, href: string): JSONContent => ({
  marks: [
    {
      attrs: { class: null, href, rel: "noopener noreferrer nofollow", target: "_blank" },
      type: "link",
    },
  ],
  text: value,
  type: "text",
});

export const emoji = (name: string): JSONContent => ({ attrs: { name }, type: "emoji" });

export const mention = (attrs: Record<string, string | null>): JSONContent => ({
  attrs: {
    contextLabel: null,
    emoji: null,
    id: null,
    itemType: null,
    text: null,
    ...attrs,
  },
  type: "mention",
});

export const heading = (level: number, ...content: JSONContent[]): JSONContent => ({
  attrs: { level },
  type: "heading",
  ...(content.length ? { content } : {}),
});

export const codeBlock = (code: string, language = "typescript"): JSONContent => ({
  attrs: { language },
  type: "codeBlock",
  ...(code.length ? { content: [{ text: code, type: "text" }] } : {}),
});

export const listItem = (...content: JSONContent[]): JSONContent => ({
  content: content.length ? content : [{ type: "paragraph" }],
  type: "listItem",
});

export const bulletList = (...items: JSONContent[]): JSONContent => ({
  content: items,
  type: "bulletList",
});

export const orderedList = (...items: JSONContent[]): JSONContent => ({
  content: items,
  type: "orderedList",
});

export const blockquote = (...content: JSONContent[]): JSONContent => ({
  content,
  type: "blockquote",
});
