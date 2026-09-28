import { AgentBlock as AgentBlockBase } from "@reintersect/tiptap/isomorphic";
import { createSvelteNode } from "#lib/svelte/index.ts";
import Component from "./Component.svelte";

export const AgentBlock = createSvelteNode(AgentBlockBase)({
  component: Component,
  addOptions() {
    return { ...this.parent?.(), contexts: new Map() };
  },
});
