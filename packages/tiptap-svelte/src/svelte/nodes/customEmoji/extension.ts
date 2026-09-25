import type { CustomEmojiOptions } from "@reintersect/tiptap/isomorphic";
import type { CustomEmojiAdapter } from "./adapter.ts";
import { CustomEmoji as CustomEmojiBase } from "@reintersect/tiptap/isomorphic";
import { createSvelteNode } from "#lib/svelte/index.ts";
import { getCustomEmojiAdapter } from "./adapter.ts";
import Component from "./Component.svelte";
import { createCustomEmojiInputRule, createCustomEmojiPasteRule } from "./shortcodeRules.ts";

export interface CustomEmojiStorage {
  adapter: CustomEmojiAdapter | undefined;
}

declare module "@tiptap/core" {
  interface Storage {
    customEmoji?: CustomEmojiStorage;
  }
}

export const CustomEmoji = createSvelteNode(CustomEmojiBase)({
  component: Component,
  addOptions() {
    const parent = this.parent?.();

    return { ...(parent ?? {}), contexts: parent?.contexts ?? new Map() };
  },
}).extend<CustomEmojiOptions, CustomEmojiStorage>({
  addStorage() {
    return { adapter: getCustomEmojiAdapter(this.options.contexts ?? new Map()) };
  },
  addInputRules() {
    return [
      createCustomEmojiInputRule({
        type: this.type,
        lookup: (name) => this.storage.adapter?.byName(name),
      }),
    ];
  },
  addPasteRules() {
    return [
      createCustomEmojiPasteRule({
        type: this.type,
        lookup: (name) => this.storage.adapter?.byName(name),
      }),
    ];
  },
});
