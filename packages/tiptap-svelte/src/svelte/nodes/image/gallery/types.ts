import type {
  GalleryImage as ViewerImage,
  GalleryItem as ViewerItem,
} from "@reintersect/ui/image-gallery";

export type { GalleryRequest } from "@reintersect/ui/image-gallery";

export interface GalleryImage extends ViewerImage {
  fileId?: string;
}

export interface GalleryThumbnailDimensions {
  src: string;
  width: number;
  height: number;
}

export interface GalleryRegistration {
  key: string;
  element: HTMLElement;
  image: () => GalleryImage | undefined;
}

export interface GalleryImageHandle {
  attach: (element: HTMLElement) => () => void;
  open: (event: MouseEvent) => void;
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
