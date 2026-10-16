import { IntegrationBlock as IntegrationBlockBase } from "@reintersect/tiptap/isomorphic";
import { SvelteNodeViewRenderer } from "#lib/svelte/index.ts";
import Component from "./Component.svelte";
import { stopsIntegrationBlockEvent } from "./frame.ts";
import { IntegrationBlockPlaceholder } from "./placeholder.ts";

export const IntegrationBlock = IntegrationBlockBase().baseNodeCreate({
  addOptions() {
    return { contexts: new Map() };
  },
  addExtensions() {
    return [IntegrationBlockPlaceholder.configure({ contexts: this.options.contexts })];
  },
  addNodeView() {
    return SvelteNodeViewRenderer(Component, this.options.contexts, {
      stopEvent: ({ event }) => stopsIntegrationBlockEvent(event),
    });
  },
});
