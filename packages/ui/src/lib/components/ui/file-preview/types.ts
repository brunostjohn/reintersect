import type { ImageVariantFormat } from "@reintersect/effect/imageVariants";
import type { Snippet } from "svelte";
import type { Attachment } from "svelte/attachments";
import type {
  GalleryAttachmentOptions,
  GalleryImage,
  ImageGallerySource,
} from "#lib/components/ui/image-gallery/index.js";

export type FilePreviewSource = ImageGallerySource;

export type FilePreviewVariant = "card" | "tile" | "preview";

export type FilePreviewTrigger = "auto" | "click" | "citation" | "deep_link";

export type FilePreviewFailureReason = "fetch" | "decode" | "render" | "library_load" | "worker";

export interface DocumentPageImageOptions {
  page: number;
  width: number;
  format: ImageVariantFormat;
}

export interface FilePreviewUrls {
  inline: string;
  thumbnail?: string;
  thumbnailSrcSet?: string;
  pageImage?: (options: DocumentPageImageOptions) => string;
  content?: "api" | "direct";
}

export type PreviewState<T> =
  | { readonly status: "idle" }
  | { readonly status: "too-large"; readonly size: number }
  | { readonly status: "loading"; readonly trigger: FilePreviewTrigger }
  | { readonly status: "ready"; readonly value: T; readonly trigger: FilePreviewTrigger }
  | { readonly status: "failed"; readonly reason: FilePreviewFailureReason };

export interface TextPreview {
  text: string;
  complete: boolean;
}

export type TextPreviewFormat = "text" | "delimited";

export interface TextPreviewPrefixOptions {
  delimited?: boolean;
}

export interface FilePreviewFile {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  pageCount?: number;
  renderedPageCount?: number;
  textPreview?: TextPreview;
  width?: number;
  height?: number;
  blurhash?: string | null;
  urls: FilePreviewUrls;
}

export interface FilePreviewGallery {
  attach(
    image: () => GalleryImage | undefined,
    options?: GalleryAttachmentOptions,
  ): Attachment<HTMLElement>;
  attachDocument(
    pages: () => readonly GalleryImage[] | undefined,
    options?: GalleryAttachmentOptions,
  ): Attachment<HTMLElement>;
}

export interface CodeFileContent {
  language: string | null;
  content: string;
  truncated: boolean;
}

export interface CodeFilePreviewBlock extends CodeFileContent {
  fileName: string;
  sizeLabel: string;
  actions?: Snippet;
}

export interface SheetPreview {
  name: string;
  rows: readonly (readonly string[])[];
  truncated: boolean;
}

export interface WorkbookPreview {
  sheets: readonly SheetPreview[];
}

export interface FileBytes {
  bytes: Uint8Array;
  truncated: boolean;
}

export interface FetchFileBytesOptions {
  maxBytes: number;
  truncate?: boolean;
}

export interface TextFile {
  text: string;
  truncated: boolean;
  lineCount: number;
}

export interface FileNameAndMimeType {
  fileName: string;
  mimeType: string;
}

export interface FileNameMimeTypeAndSize extends FileNameAndMimeType {
  size: number;
}
