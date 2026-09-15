import type {
  GalleryImage as ViewerImage,
  GalleryItem as ViewerItem,
} from "@reintersect/ui/image-gallery";

export type { GalleryAttachmentOptions, GalleryRequest } from "@reintersect/ui/image-gallery";

export interface GalleryImage extends ViewerImage {
  fileId?: string;
}

export interface GalleryItem extends ViewerItem {
  fileId?: string;
}

export interface ImageAttributes {
  blurhash?: string | null;
  src?: string | null;
  id?: string | null;
  alt?: string | null;
  title?: string | null;
  width?: number | null;
  height?: number | null;
}
