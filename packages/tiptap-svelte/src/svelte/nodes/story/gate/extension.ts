import { GateMark as GateMarkBase } from "@reintersect/tiptap/isomorphic";
import { type MarkConfig, mergeAttributes } from "@tiptap/core";
import { createSvelteMark } from "#lib/svelte/index.ts";
import { STORY_GATE_MARK_CLASS } from "#svelte/nodes/story/visual.ts";
import GateMarkView from "./GateMarkView.svelte";

const renderGateHTML: MarkConfig["renderHTML"] = ({ HTMLAttributes }) => [
  "span",
  mergeAttributes(HTMLAttributes, { class: STORY_GATE_MARK_CLASS }),
  0,
];

export const StaticGateMark = GateMarkBase().baseMarkCreate({ renderHTML: renderGateHTML });

export const GateMark = createSvelteMark(GateMarkBase)({
  component: GateMarkView,
  addOptions() {
    return { ...this.parent?.(), contexts: new Map() };
  },
}).extend({ renderHTML: renderGateHTML });
