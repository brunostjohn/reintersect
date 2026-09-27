import type { FilePreviewKind, FilePreviewUrls } from "@reintersect/ui/file-preview";
import {
  attachmentFileUrl,
  attachmentThumbSrcSet,
  attachmentThumbUrl,
} from "#svelte/nodes/image/pictureSources.ts";

export interface FileUrlsOptions {
  id?: string | null;
  title?: string | null;
  file?: string | null;
  kind: FilePreviewKind;
}

export const fileUrls = ({ id, title, file, kind }: FileUrlsOptions) => {
  if (id) {
    const pdf = kind === "pdf";

    return {
      inline: attachmentFileUrl({ fileUploadId: id, title }),
      thumbnail: pdf ? attachmentThumbUrl({ fileUploadId: id, title }) : undefined,
      thumbnailSrcSet: pdf ? attachmentThumbSrcSet({ fileUploadId: id, title }) : undefined,
      content: "api",
    } satisfies FilePreviewUrls;
  }

  if (file) return { inline: file, content: "direct" } satisfies FilePreviewUrls;
};

export function formatFileSize(bytes: number): string {
  if (bytes === 0) return "0 B"; // i18n-ignore: file size unit
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const size = parseFloat((bytes / k ** i).toFixed(2));
  return `${size} ${sizes[i]}`;
}
