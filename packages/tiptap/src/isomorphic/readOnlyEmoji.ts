import { mergeAttributes, Node } from "@tiptap/core";
import { emojiNodeText } from "#isomorphic/emoji.ts";

export interface ReadOnlyEmojiOptions {
  HTMLAttributes: Record<string, unknown>;
}

export const ReadOnlyEmoji = Node.create<ReadOnlyEmojiOptions>({
  name: "emoji",
  inline: true,
  group: "inline",
  selectable: false,

  addOptions() {
    return { HTMLAttributes: {} };
  },

  addAttributes() {
    return {
      name: {
        default: null,
        parseHTML: (element) => element.dataset.name,
        renderHTML: (attributes) => ({ "data-name": attributes.name }),
      },
    };
  },

  parseHTML() {
    return [{ tag: `span[data-type="${this.name}"]` }];
  },

  renderHTML({ HTMLAttributes, node }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, this.options.HTMLAttributes, { "data-type": this.name }),
      emojiNodeText(node.attrs.name),
    ];
  },

  renderText({ node }) {
    return emojiNodeText(node.attrs.name);
  },

  renderMarkdown: (node) => (node.attrs?.name ? `:${node.attrs.name}:` : ""),
});
