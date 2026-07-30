import type { CustomImageOptions as BaseCustomImageOptions } from "#isomorphic/index.ts";
import type { Contexts } from "#lib/svelte/index.ts";
import { Image as ImageBase } from "#isomorphic/index.ts";
import { SvelteNodeViewRenderer } from "#lib/svelte/index.ts";
import ImageViewBlock from "./ImageViewBlock.svelte";

export type {
  DownloadImageCommandProps,
  ImageAction,
  ImageActionProps,
  ReplaceImagePlaceholderAttrs,
  SetImageAttrs,
} from "#isomorphic/index.ts";
export {
  getPreferredImageDimensions,
  IMAGE_ACTIONS_MERGE_WIDTH,
  MAX_IMAGE_HEIGHT,
  MAX_IMAGE_WIDTH,
  MIN_IMAGE_HEIGHT,
  MIN_IMAGE_WIDTH,
} from "#isomorphic/index.ts";

export interface CustomImageOptions extends BaseCustomImageOptions {
  contexts: Contexts;
}

export const Image = ImageBase.extend<CustomImageOptions>({
  addOptions() {
    const parent = this.parent?.();

    return {
      ...parent,
      allowBase64: parent?.allowBase64 ?? false,
      HTMLAttributes: parent?.HTMLAttributes ?? {},
      resize: parent?.resize ?? false,
      inline: parent?.inline ?? false,
      allowedMimeTypes: parent?.allowedMimeTypes ?? [],
      maxFileSize: parent?.maxFileSize ?? 0,
      uploadFn: parent?.uploadFn,
      onToggle: parent?.onToggle,
      downloadImage: parent?.downloadImage,
      copyImage: parent?.copyImage,
      copyLink: parent?.copyLink,
      contexts: new Map(),
    };
  },
  addNodeView() {
    return SvelteNodeViewRenderer(ImageViewBlock, this.options.contexts, {
      attrs: {
        class: "block-node",
      },
    });
  },
});
