import {
  HiddenBlock as HiddenBlockBase,
  HiddenInline as HiddenInlineBase,
} from "@reintersect/tiptap/isomorphic";
import { createSvelteNode } from "#lib/svelte/index.ts";
import HiddenBlockView from "./HiddenBlockView.svelte";
import HiddenInlineView from "./HiddenInlineView.svelte";

export const HiddenBlock = createSvelteNode(HiddenBlockBase)({
  component: HiddenBlockView,
  addOptions() {
    return { ...this.parent?.(), contexts: new Map() };
  },
});

export const HiddenInline = createSvelteNode(HiddenInlineBase)({
  component: HiddenInlineView,
  addOptions() {
    return { ...this.parent?.(), contexts: new Map() };
  },
});
