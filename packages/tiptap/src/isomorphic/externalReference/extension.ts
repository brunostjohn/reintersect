import type { ExternalReferenceOptions } from "./types.ts";
import { Option, Schema } from "effect";
import { inlineAtomBackspace } from "#lib/inlineAtom.ts";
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
    return { Backspace: inlineAtomBackspace(this.name) };
  },
});
