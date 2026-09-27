import type {
  GalleryAttachmentOptions,
  GalleryImage,
} from "#lib/components/ui/image-gallery/index.js";
import type { FilePreviewGallery } from "./types.ts";

export interface DocumentPageSource<Meta> {
  items(meta: Meta): readonly GalleryImage[];
}

export interface DocumentGalleryAttachmentOptions<Meta> {
  gallery: FilePreviewGallery;
  pages: DocumentPageSource<Meta>;
  meta: Meta;
  options?: GalleryAttachmentOptions;
}

export const documentGalleryAttachment = <Meta>({
  gallery,
  pages,
  meta,
  options,
}: DocumentGalleryAttachmentOptions<Meta>) =>
  gallery.attachDocument(() => pages.items(meta), options);
