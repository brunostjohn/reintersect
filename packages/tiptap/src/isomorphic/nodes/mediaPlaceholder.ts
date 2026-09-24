import { Node } from "@tiptap/core";

export const MediaPlaceholder = Node.create({
  name: "mediaPlaceholder",
  group: "block",
  atom: true,
  addAttributes: () => ({
    url: {
      default: "",
      validate: "string",
      parseHTML: (element: HTMLElement) => element.textContent ?? "",
    },
  }),
  parseHTML: () => [{ tag: "span[data-media-placeholder]" }],
  renderText: ({ node }) => node.attrs.url,
  renderHTML: ({ node }) => ["span", { "data-media-placeholder": "" }, node.attrs.url],
});
