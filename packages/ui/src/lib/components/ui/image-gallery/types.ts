import type { FilePreviewKind } from "@reintersect/effect/types/filePreviewKind";
import type { Effect } from "effect";
import type { ImageGallerySource } from "./analytics.ts";

export type GallerySlideContent = "image" | "dom";

export type GalleryMotion = "zoom" | "settle";

export interface GalleryDocumentMeta {
  fileId: string;
  fileName: string;
  kind: FilePreviewKind;
  page: number;
  pageCount: number;
  openUrl?: string;
}

export interface GalleryImage {
  src: string;
  fileId?: string;
  thumbnailSrc?: string;
  placeholderSrc?: string;
  alt: string;
  width: number;
  height: number;
  blurhash?: string | null;
  content?: GallerySlideContent;
  revision?: string;
  document?: GalleryDocumentMeta;
  render?: () => Effect.Effect<void>;
  requestThumbnail?: () => void;
  mountSlide?: (host: HTMLElement) => () => void;
}

export type GalleryItem<T extends GalleryImage = GalleryImage> = T & {
  key: string;
  element: HTMLElement;
  scope: string;
  motion?: GalleryMotion;
  failed?: boolean;
};

export interface GalleryFileQuery {
  fileId: string;
  page?: number;
}

export interface GalleryAttachmentOptions {
  openOnClick?: boolean | (() => boolean);
  motion?: GalleryMotion;
}

export interface GalleryRequest {
  key: string;
  opener: HTMLElement;
  keyboard: boolean;
  source: ImageGallerySource;
  scope: string;
  motion?: GalleryMotion;
  onfailure?: (reason: "viewer_load") => void;
}
