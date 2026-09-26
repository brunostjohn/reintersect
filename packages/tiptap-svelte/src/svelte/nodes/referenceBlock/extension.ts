import { ReferenceBlock as ReferenceBlockBase } from "@reintersect/tiptap/isomorphic";
import { createSvelteNode } from "#lib/svelte/index.ts";
import Component from "./Component.svelte";

export const ReferenceBlock = createSvelteNode(ReferenceBlockBase)({
  component: Component,
  addOptions() {
    return { ...this.parent?.(), contexts: new Map() };
  },
});
