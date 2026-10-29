import type { ProvenanceAttrs } from "./attrs";
import { mergeAttributes } from "@tiptap/core";
import { createMarkBase } from "#lib/mark.ts";
import { provenanceAttrsFromHtml, provenanceAttrsToHtml } from "./attrs";

export const Provenance = createMarkBase({
  name: "provenance",
  // Several sources can cover overlapping spans, so the mark must not exclude itself.
  excludes: "",
  inclusive: false,

  addAttributes() {
    return {
      sources: { default: [], rendered: false },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-provenance]",
        getAttrs: (element: HTMLElement | string) =>
          typeof element === "string" ? false : provenanceAttrsFromHtml(element),
      },
    ];
  },

  renderHTML({ HTMLAttributes, mark }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, provenanceAttrsToHtml(mark.attrs as ProvenanceAttrs)),
      0,
    ];
  },

  renderMarkdown({ parent }) {
    return parent;
  },
});
