import { MessageRun as MessageRunBase } from "@reintersect/tiptap/isomorphic";
import { createSvelteNode } from "#lib/svelte/index.ts";
import MessageRunView from "./MessageRunView.svelte";

export const MessageRun = createSvelteNode(MessageRunBase)({
  component: MessageRunView,
  addOptions() {
    return { ...this.parent?.(), contexts: new Map() };
  },
});
