import { ExternalReference as ExternalReferenceBase } from "@reintersect/tiptap/isomorphic";
import { createSvelteNode } from "#lib/svelte/index.ts";
import Component from "./Component.svelte";

export const ExternalReference = createSvelteNode(ExternalReferenceBase)({
  component: Component,
  addOptions() {
    return { ...this.parent?.(), contexts: new Map() };
  },
});
