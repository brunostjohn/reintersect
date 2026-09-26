import type { Contexts } from "#lib/svelte/index.ts";
import { Quote as QuoteBase } from "@reintersect/tiptap/isomorphic";
import { SvelteNodeViewRenderer } from "#lib/svelte/index.ts";
import { QuotePaste } from "./paste";
import QuoteView from "./QuoteView.svelte";

export const Quote = QuoteBase().baseNodeCreate({
  atom: true,

  addOptions() {
    return { contexts: new Map() };
  },

  addExtensions() {
    return [QuotePaste];
  },

  addNodeView() {
    return SvelteNodeViewRenderer(QuoteView, this.options.contexts, {
      attrs: {
        class: "block-node",
      },
    });
  },
});

export const createQuote = (contexts: Contexts) => Quote.configure({ contexts });
