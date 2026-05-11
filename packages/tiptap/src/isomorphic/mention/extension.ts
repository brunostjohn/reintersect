import type { MentionOptions } from "./types";
import { createInlineMarkdownSpec, mergeAttributes } from "@tiptap/core";
import { isChangeOrigin } from "@tiptap/extension-collaboration";
import { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { PluginKey } from "@tiptap/pm/state";
import { Suggestion } from "@tiptap/suggestion";
import { createNodeBase } from "@/lib/node";

export const Mention = createNodeBase<MentionOptions>({
  name: "mention",
  priority: 101,
  group: "inline",
  inline: true,
  selectable: false,
  atom: true,

  addOptions() {
    return {
      HTMLAttributes: {},
      deleteTriggerWithBackspace: true,
      renderSuggestion: undefined,
    };
  },

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-id"),
        renderHTML: (attributes) => {
          if (!attributes.id) {
            return {};
          }

          return {
            "data-id": attributes.id,
          };
        },
      },

      text: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-text"),
        renderHTML: (attributes) => {
          if (!attributes.text) {
            return {};
          }

          return {
            "data-text": attributes.text,
          };
        },
      },

      itemType: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-mention-type"),
        renderHTML: (attributes) => {
          if (!attributes.itemType) {
            return {};
          }

          return {
            "data-mention-type": attributes.itemType,
          };
        },
      },
    };
  },

  renderText({ node }) {
    return `@${node.attrs.text ?? node.attrs.id}`;
  },

  parseHTML() {
    return [
      {
        tag: `span[data-type="${this.name}"]`,
        getAttrs: (element) => {
          if (
            !(
              element.hasAttribute("data-id") &&
              element.hasAttribute("data-text") &&
              element.hasAttribute("data-mention-type")
            )
          ) {
            return false;
          }

          return {
            id: element.getAttribute("data-id"),
            text: element.getAttribute("data-text"),
            itemType: element.getAttribute("data-mention-type"),
          };
        },
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const mergedOptions = { ...this.options };

    mergedOptions.HTMLAttributes = mergeAttributes(
      { "data-type": this.name },
      this.options.HTMLAttributes,
      HTMLAttributes,
    );

    return [
      "span",
      mergeAttributes({ "data-type": this.name }, this.options.HTMLAttributes, HTMLAttributes),
      `@${node.attrs.text ?? node.attrs.id}`,
    ];
  },

  addKeyboardShortcuts() {
    return {
      Backspace: () =>
        this.editor.commands.command(({ tr, state }) => {
          let isMention = false;
          const { selection } = state;
          const { empty, anchor } = selection;

          if (!empty) {
            return false;
          }

          // Store node and position for later use
          let mentionNode = new ProseMirrorNode();
          let mentionPos = 0;

          state.doc.nodesBetween(anchor - 1, anchor, (node, pos) => {
            if (node.type.name === this.name) {
              isMention = true;
              mentionNode = node;
              mentionPos = pos;
              return false;
            }
          });

          if (isMention) {
            tr.insertText(
              this.options.deleteTriggerWithBackspace
                ? ""
                : mentionNode.attrs.mentionSuggestionChar,
              mentionPos,
              mentionPos + mentionNode.nodeSize,
            );
          }

          return isMention;
        }),
    };
  },

  addProseMirrorPlugins() {
    const pluginKey = new PluginKey("mention");

    const suggestionPlugin = Suggestion({
      editor: this.editor,
      char: "@",
      pluginKey,
      allowSpaces: true,
      render: this.options.renderSuggestion ?? (() => ({})),
      command: ({ editor, range, props }) => {
        // increase range.to by one when the next node is of type "text"
        // and starts with a space character
        const { nodeAfter } = editor.view.state.selection.$to;
        const overrideSpace = nodeAfter?.text?.startsWith(" ");

        if (overrideSpace) {
          range.to += 1;
        }

        editor
          .chain()
          .focus()
          .insertContentAt(range, [
            {
              type: "mention",
              attrs: { ...props },
            },
            {
              type: "text",
              text: " ",
            },
          ])
          .run();

        // get reference to `window` object from editor element, to support cross-frame JS usage
        editor.view.dom.ownerDocument.defaultView?.getSelection()?.collapseToEnd();
      },
      allow: ({ state, range }) => {
        const $from = state.doc.resolve(range.from);
        const type = state.schema.nodes.mention;
        const allow = !!$from.parent.type.contentMatch.matchType(type);

        return allow;
      },
      shouldShow: ({ transaction }) => isChangeOrigin(transaction),
    });

    return [suggestionPlugin];
  },

  ...createInlineMarkdownSpec({
    nodeName: "mention",
    name: "@",
    selfClosing: true,
    allowedAttributes: ["id", "mention-type"],
    parseAttributes: (attrString: string) => {
      const attrs: Record<string, any> = {};

      const regex = /(\w+)=(?:"([^"]*)"|'([^']*)')/g;
      let match = regex.exec(attrString);

      while (match !== null) {
        const [, key, doubleQuoted, singleQuoted] = match;
        const value = doubleQuoted ?? singleQuoted;
        attrs[key] = value;
        match = regex.exec(attrString);
      }

      return attrs;
    },
    serializeAttributes: (attrs: Record<string, any>) =>
      Object.entries(attrs)
        .filter(([, value]) => value !== undefined && value !== null)
        .map(([key, value]) => `${key}="${value}"`)
        .join(" "),
  }),
});
