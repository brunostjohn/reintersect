import { PrivateSection as PrivateSectionBase } from "@reintersect/tiptap/isomorphic";
import { createSvelteNode } from "#lib/svelte/index.ts";
import PrivateSectionView from "./PrivateSectionView.svelte";

export const PrivateSection = createSvelteNode(PrivateSectionBase)({
  component: PrivateSectionView,
  addOptions() {
    return { ...this.parent?.(), contexts: new Map() };
  },
});
