import type { FilePlaceholderOptions as BaseFilePlaceholderOptions } from "#isomorphic/index.ts";
import type { Contexts } from "#lib/svelte/index.ts";
import { FilePlaceholder as FilePlaceholderBase } from "#isomorphic/index.ts";
import { SvelteNodeViewRenderer } from "#lib/svelte/index.ts";
import FilePlaceholderNodeView from "./components/FilePlaceholderNodeView.svelte";

export interface FilePlaceholderOptions extends BaseFilePlaceholderOptions {
  contexts: Contexts;
}

export const FilePlaceholder = FilePlaceholderBase.extend<FilePlaceholderOptions>({
  addOptions() {
    const parent = this.parent?.();

    return {
      ...parent,
      inline: parent?.inline ?? true,
      HTMLAttributes: parent?.HTMLAttributes ?? {},
      contexts: new Map(),
    };
  },
  addNodeView() {
    return SvelteNodeViewRenderer(FilePlaceholderNodeView, this.options.contexts);
  },
});
