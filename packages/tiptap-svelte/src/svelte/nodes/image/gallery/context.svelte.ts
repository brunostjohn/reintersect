import type {
  GalleryAttachmentOptions,
  GalleryFileQuery,
  ImageGallerySource,
} from "@reintersect/ui/image-gallery";
import type { GalleryImage, ImageAttributes } from "./types.ts";
import {
  joinGalleryDirectory,
  ImageGallery as SharedImageGallery,
} from "@reintersect/ui/image-gallery";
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

  attachImage(image: () => GalleryImage | undefined, options?: GalleryAttachmentOptions) {
    return this.#gallery.attach(image, options);
  }

  attachDocument(
    pages: () => readonly GalleryImage[] | undefined,
    options?: GalleryAttachmentOptions,
  ) {
    return this.#gallery.attachDocument(pages, options);
  }

  open(event: MouseEvent) {
    this.#gallery.open(event);
  }

  find(query: GalleryFileQuery) {
    return this.#gallery.find(query);
  }

  hasFile(fileId: string) {
    return this.#gallery.hasFile(fileId);
  }

  openDocument(query: GalleryFileQuery) {
    return this.#gallery.openDocument(query);
  }

  close() {
    this.#gallery.close();
  }
}

export const provideImageGallery = () => {
  const gallery = setContext(IMAGE_GALLERY_CONTEXT_KEY, new ImageGallery("read_only"));
  joinGalleryDirectory(gallery);
  return gallery;
};

export const useImageGallery = () =>
  getContext<ImageGallery | undefined>(IMAGE_GALLERY_CONTEXT_KEY);
