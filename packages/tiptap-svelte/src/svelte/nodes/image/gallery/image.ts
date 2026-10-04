import type { MediaAdapter } from "#svelte/nodes/image/mediaAdapter.ts";
import type { GalleryImage, ImageAttributes } from "./types.ts";
import { ATTACHMENT_MAX_WIDTH } from "@reintersect/effect/imageVariants";
import { ATTACHMENT_THUMB_WIDTH, isFileUploadSrc } from "#svelte/nodes/image/pictureSources.ts";

export const resolveGalleryImage = (
  attrs: ImageAttributes,
  media: MediaAdapter | undefined,
): GalleryImage | undefined => {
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

  if (!uploaded) return { ...image, src };
  if (!media) return undefined;

  return {
    ...image,
    src: media.variantUrl({
      fileUploadId: src,
      title,
      width: ATTACHMENT_MAX_WIDTH,
      format: "webp",
    }),
    thumbnailSrc: media.variantUrl({
      fileUploadId: src,
      title,
      width: ATTACHMENT_THUMB_WIDTH,
      format: "webp",
    }),
    fileId: src,
  };
};
