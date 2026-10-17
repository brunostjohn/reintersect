export type FilePreviewKind = "image" | "pages" | "other";

export interface FileActions {
  share: () => void;
  sharing: boolean;
  copyLink: () => void;
  openInBrowser: () => void;
}

export interface GalleryImage {
  readonly key: string;
  readonly uri: string;
  readonly headers?: Record<string, string>;
  readonly blurhash?: string | null;
  readonly alt?: string | null;
  readonly fileId?: string;
}
