import type { JSONContent } from "@tiptap/core";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { Option, Schema } from "effect";
import { createNodeBase } from "#lib/node.ts";
import { type PollAttrs, PollAttrsSchema, pollText } from "./attrs.ts";

export const makePollNode = (attrs: PollAttrs): JSONContent => ({
  type: "poll",
  attrs: Schema.decodeUnknownSync(PollAttrsSchema)(attrs),
});

export const Poll = createNodeBase({
  name: "poll",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  isolating: true,

  addAttributes: () => ({
    id: { default: "" },
    question: { default: "" },
    options: { default: [] },
    allowMultiple: { default: false },
    closesAt: { default: null },
    published: { default: false },
  }),

  parseHTML: () => [
    {
      tag: 'div[data-type="poll"]',
      priority: 1001,
      getAttrs: (element) =>
        Option.getOrElse(
          Schema.decodeUnknownOption(Schema.parseJson(PollAttrsSchema))(
            element.getAttribute("data-poll"),
          ),
          () => false as const,
        ),
    },
  ],

  renderHTML: ({ node }) => [
    "div",
    {
      "data-type": "poll",
      "data-poll": JSON.stringify(node.attrs),
      "data-anchor-skip": "",
    },
    ...Option.match(Schema.decodeUnknownOption(PollAttrsSchema)(node.attrs), {
      onNone: () => [],
      onSome: ({ question, options }) => [
        ["p", {}, question],
        ["ul", {}, ...options.map(({ label }) => ["li", {}, label])],
      ],
    }),
  ],

  renderText: ({ node }) => pollText(node.attrs),
  renderMarkdown: (node) => pollText(node.attrs),

  addKeyboardShortcuts() {
    return {
      Enter: () => {
        const { selection } = this.editor.state;
        if (!(selection instanceof NodeSelection && selection.node.type.name === this.name)) {
          return false;
        }

        return this.editor.commands.command(({ tr, state }) => {
          const $end = state.doc.resolve(selection.to);
          const { paragraph } = state.schema.nodes;
          if (!$end.parent.canReplaceWith($end.index(), $end.index(), paragraph)) return false;

          tr.insert(selection.to, paragraph.create());
          tr.setSelection(TextSelection.create(tr.doc, selection.to + 1));
          return true;
        });
      },
    };
  },
});
