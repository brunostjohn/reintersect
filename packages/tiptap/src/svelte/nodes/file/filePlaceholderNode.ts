import type { FilePlaceholderOptions as BaseFilePlaceholderOptions } from "@/isomorphic";
import type { Contexts } from "@/lib/svelte";
import { FilePlaceholder as FilePlaceholderBase } from "@/isomorphic";
import { SvelteNodeViewRenderer } from "@/lib/svelte";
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
