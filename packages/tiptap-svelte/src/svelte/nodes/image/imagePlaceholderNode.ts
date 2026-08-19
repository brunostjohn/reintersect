import type { ImagePlaceholderOptions as BaseImagePlaceholderOptions } from "@reintersect/tiptap/isomorphic";
import type { Contexts } from "#lib/svelte/index.ts";
import { ImagePlaceholder as ImagePlaceholderBase } from "@reintersect/tiptap/isomorphic";
import { SvelteNodeViewRenderer } from "#lib/svelte/index.ts";
import ImagePlaceholderNodeView from "./components/ImagePlaceholderNodeView.svelte";

export interface ImagePlaceholderOptions extends BaseImagePlaceholderOptions {
  contexts: Contexts;
}

export const ImagePlaceholder = ImagePlaceholderBase.extend<ImagePlaceholderOptions>({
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
    return SvelteNodeViewRenderer(ImagePlaceholderNodeView, this.options.contexts);
  },
});
