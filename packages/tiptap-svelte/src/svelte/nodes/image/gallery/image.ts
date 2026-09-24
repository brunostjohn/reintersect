import type { GalleryImage, ImageAttributes } from "./types.ts";
import {
  attachmentThumbUrl,
  attachmentViewerUrl,
  isFileUploadSrc,
} from "#svelte/nodes/image/pictureSources.ts";

export const resolveGalleryImage = (attrs: ImageAttributes): GalleryImage | undefined => {
  const { src, title } = attrs;
  if (!src) return undefined;

  const uploaded = isFileUploadSrc(src) && /^[a-z0-9]+$/i.test(src);
  if (!(uploaded || /^(https?:\/\/|blob:)/i.test(src))) return undefined;

  const image = {
    blurhash: attrs.blurhash,
    alt: attrs.alt ?? "",
    width: Math.max(0, attrs.width ?? 0),
    height: Math.max(0, attrs.height ?? 0),
  };

  return uploaded
    ? {
        ...image,
        src: attachmentViewerUrl({ fileUploadId: src, title }),
        thumbnailSrc: attachmentThumbUrl({ fileUploadId: src, title }),
        fileId: src,
      }
    : { ...image, src };
};
