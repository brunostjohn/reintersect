import { Mention as MentionBase } from "@reintersect/tiptap/isomorphic";
import { createSvelteNode } from "#lib/svelte/index.ts";
import MentionComponent from "./Component.svelte";

export { MentionComponent };

export const Mention = createSvelteNode(MentionBase)({
  component: MentionComponent,
  addOptions() {
    const parentOptions = this.parent?.();

    return { ...(parentOptions ?? {}), contexts: parentOptions?.contexts ?? new Map() };
  },
});
