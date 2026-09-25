import type { CustomEmojiOptions } from "./types.ts";
import { mergeAttributes } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { Option } from "effect";
import { createNodeBase } from "#lib/node.ts";
import { customEmojiAttrsOption, customEmojiShortcode } from "./attrs.ts";

export const CustomEmoji = createNodeBase<CustomEmojiOptions>({
  name: "customEmoji",
  priority: 101,
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addOptions: () => ({ HTMLAttributes: {} }),

  addAttributes: () => ({
    id: {
      default: null,
      parseHTML: (element) => element.getAttribute("data-id"),
      renderHTML: (attributes) => ({ "data-id": attributes.id }),
    },
    name: {
      default: null,
      parseHTML: (element) => element.getAttribute("data-name"),
      renderHTML: (attributes) => ({ "data-name": attributes.name }),
    },
  }),

  parseHTML: () => [
    {
      tag: 'span[data-type="customEmoji"]',
      getAttrs: (element) =>
        Option.getOrElse(
          customEmojiAttrsOption({
            id: element.getAttribute("data-id"),
            name: element.getAttribute("data-name"),
          }),
          () => false as const,
        ),
    },
  ],

  renderHTML({ node, HTMLAttributes }) {
    return [
      "span",
      mergeAttributes({ "data-type": this.name }, this.options.HTMLAttributes, HTMLAttributes),
      customEmojiShortcode(node.attrs.name),
    ];
  },

  renderText: ({ node }) => customEmojiShortcode(node.attrs.name),
  renderMarkdown: (node) => customEmojiShortcode(node.attrs?.name),

  addKeyboardShortcuts() {
    return {
      Backspace: () =>
        this.editor.commands.command(({ tr, state }) => {
          const { selection } = state;

          if (selection instanceof NodeSelection && selection.node.type.name === this.name) {
            tr.delete(selection.from, selection.to);
            return true;
          }
          if (!selection.empty) return false;

          const previous = selection.$anchor.nodeBefore;
          if (previous?.type.name !== this.name) return false;

          tr.setSelection(NodeSelection.create(state.doc, selection.from - previous.nodeSize));
          return true;
        }),
    };
  },
});
