import { Provenance } from "@reintersect/tiptap/isomorphic";
import { createSvelteMark } from "#lib/svelte/index.ts";
import ProvenanceMarkView from "./ProvenanceMarkView.svelte";

export const StoryProvenance = createSvelteMark(Provenance)({
  component: ProvenanceMarkView,
  addOptions() {
    return { ...this.parent?.(), contexts: new Map() };
  },
});
