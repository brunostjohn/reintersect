import type { FilePreviewGallery } from "@reintersect/ui/file-preview";
import type { GalleryAttachmentOptions, GalleryImage } from "@reintersect/ui/image-gallery";
import type { ImageGallery } from "#svelte/nodes/image/gallery/context.svelte.ts";

export class FilePreviewGalleryAdapter implements FilePreviewGallery {
  readonly #gallery: ImageGallery;

  constructor(gallery: ImageGallery) {
    this.#gallery = gallery;
  }

  attach(image: () => GalleryImage | undefined, options?: GalleryAttachmentOptions) {
    return this.#gallery.attachImage(image, options);
  }

  attachDocument(
    pages: () => readonly GalleryImage[] | undefined,
    options?: GalleryAttachmentOptions,
  ) {
    return this.#gallery.attachDocument(pages, options);
  }
}
