import type { ExternalReferenceOptions } from "./types.ts";
import { NodeSelection } from "@tiptap/pm/state";
import { Option, Schema } from "effect";
import { createNodeBase } from "#lib/node.ts";
import { ExternalReferenceAttrsSchema, externalReferenceText } from "./attrs.ts";

export const ExternalReference = createNodeBase<ExternalReferenceOptions>({
  name: "externalReference",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addOptions: () => ({}),

  addAttributes: () => ({
    provider: { default: null },
    identifier: { default: null },
    url: { default: null },
    title: { default: null },
  }),

  parseHTML: () => [
    {
      tag: '[data-type="externalReference"]',
      getAttrs: (element) =>
        Option.getOrElse(
          Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)({
            provider: element.getAttribute("data-provider"),
            identifier: element.getAttribute("data-identifier"),
            url: element.getAttribute("data-url"),
            title: element.getAttribute("data-title"),
          }),
          () => false as const,
        ),
    },
  ],

  renderHTML: ({ node }) => [
    "span",
    {
      "data-type": "externalReference",
      "data-provider": node.attrs.provider,
      "data-identifier": node.attrs.identifier,
      "data-url": node.attrs.url,
      "data-title": node.attrs.title,
    },
    externalReferenceText(node.attrs),
  ],

  renderText: ({ node }) => externalReferenceText(node.attrs),
  renderMarkdown: (node) => externalReferenceText(node.attrs),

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
