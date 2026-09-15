import type { GalleryAttachmentOptions, ImageGallerySource } from "@reintersect/ui/image-gallery";
import type { GalleryImage, ImageAttributes } from "./types.ts";
import { ImageGallery as SharedImageGallery } from "@reintersect/ui/image-gallery";
import { getContext, setContext } from "svelte";
import { resolveGalleryImage } from "./image.ts";

export const IMAGE_GALLERY_CONTEXT_KEY = "@reintersect/tiptap/image-gallery";

export class ImageGallery {
  readonly #gallery: SharedImageGallery<GalleryImage>;

  constructor(source: ImageGallerySource) {
    this.#gallery = new SharedImageGallery(source);
  }

  get images() {
    return this.#gallery.images;
  }

  get request() {
    return this.#gallery.request;
  }

  attach(attributes: () => ImageAttributes, options?: GalleryAttachmentOptions) {
    return this.#gallery.attach(() => resolveGalleryImage(attributes()), options);
  }

  open(event: MouseEvent) {
    this.#gallery.open(event);
  }

  close() {
    this.#gallery.close();
  }
}

export const provideImageGallery = () =>
  setContext(IMAGE_GALLERY_CONTEXT_KEY, new ImageGallery("read_only"));

export const useImageGallery = () =>
  getContext<ImageGallery | undefined>(IMAGE_GALLERY_CONTEXT_KEY);
