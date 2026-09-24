import type { ImageGallerySource } from "./analytics.ts";

export interface GalleryImage {
  src: string;
  thumbnailSrc?: string;
  alt: string;
  width: number;
  height: number;
  blurhash?: string | null;
}

export type GalleryItem<T extends GalleryImage = GalleryImage> = T & {
  key: string;
  element: HTMLElement;
  failed?: boolean;
};

export interface GalleryAttachmentOptions {
  openOnClick?: boolean | (() => boolean);
}

export interface GalleryRequest {
  key: string;
  opener: HTMLElement;
  keyboard: boolean;
  source: ImageGallerySource;
}
