import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { createId } from "@paralleldrive/cuid2";
import { clonePoll, type PollAttrs, Poll as PollBase } from "@reintersect/tiptap/isomorphic";
import { Fragment, Slice } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import { createSvelteNode } from "#lib/svelte/index.ts";
import Component from "./Component.svelte";

const clonePastedPoll = (node: ProseMirrorNode): ProseMirrorNode => {
  if (node.type.name === "poll")
    return node.type.create(clonePoll(node.attrs as PollAttrs, createId));
  return node.copy(Fragment.fromArray(node.children.map(clonePastedPoll)));
};

const containsPoll = (node: ProseMirrorNode): boolean =>
  node.type.name === "poll" || node.children.some(containsPoll);

export const Poll = createSvelteNode(PollBase)({
  component: Component,
  addOptions() {
    return { ...this.parent?.(), contexts: new Map() };
  },
}).extend({
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handlePaste: (view, _event, slice) => {
            if (!slice.content.content.some(containsPoll)) return false;
            const copy = new Slice(
              Fragment.fromArray(slice.content.content.map(clonePastedPoll)),
              slice.openStart,
              slice.openEnd,
            );
            view.dispatch(view.state.tr.replaceSelection(copy).scrollIntoView());
            return true;
          },
        },
      }),
    ];
  },
});
