import type { FilePreviewKind, FilePreviewUrls } from "@reintersect/ui/file-preview";
import type { MediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
import {
  ATTACHMENT_THUMB_SRCSET_WIDTHS,
  ATTACHMENT_THUMB_WIDTH,
  largestVariantUrl,
  variantSrcSet,
} from "#svelte/nodes/image/pictureSources.ts";

export interface FileUrlsOptions {
  id?: string | null;
  title?: string | null;
  file?: string | null;
  kind: FilePreviewKind;
  media: MediaAdapter | undefined;
}

export const fileUrls = ({ id, title, file, kind, media }: FileUrlsOptions) => {
  const upload = id ? { fileUploadId: id, title } : undefined;
  const inline = upload && media?.fileUrl(upload);

  if (upload && media && inline !== undefined) {
    const thumbnail = kind === "pdf" || kind === "image";
    const { variantUrl } = media;

    return {
      inline: kind === "image" ? largestVariantUrl({ ...upload, variantUrl }) : inline,
      thumbnail: thumbnail
        ? variantUrl({ ...upload, width: ATTACHMENT_THUMB_WIDTH, format: "webp" })
        : undefined,
      thumbnailSrcSet: thumbnail
        ? variantSrcSet({
            ...upload,
            variantUrl,
            widths: ATTACHMENT_THUMB_SRCSET_WIDTHS,
            format: "webp",
          })
        : undefined,
      content: media.fileContent,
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
