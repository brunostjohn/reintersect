import type { ImageGallerySource } from "./analytics.ts";

export interface GalleryImage {
  src: string;
  alt: string;
  width: number;
  height: number;
  blurhash?: string | null;
}

export interface GalleryItem extends GalleryImage {
  key: string;
  element: HTMLElement;
  failed?: boolean;
}

export interface GalleryRequest {
  key: string;
  opener: HTMLElement;
  keyboard: boolean;
  source: ImageGallerySource;
}
