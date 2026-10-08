export type FilePreviewKind = "image" | "pages" | "other";

export interface FileActions {
  share: () => void;
  sharing: boolean;
  copyLink: () => void;
  openInBrowser: () => void;
}
