import type { ImageAttributes } from "./types.ts";
import { getAssetUrl } from "#svelte/nodes/utils.ts";

export const resolveGalleryImage = (attrs: ImageAttributes) => {
  const { src } = attrs;
  if (!src) return undefined;

  const uploaded = /^[a-z0-9]+$/i.test(src);
  const url = uploaded ? getAssetUrl("image", `${src}/${attrs.title ?? ""}`) : src;
  if (!(url && /^(https?:\/\/|blob:)/i.test(url))) return undefined;

  return {
    blurhash: attrs.blurhash,
    src: url,
    alt: attrs.alt ?? "",
    width: Math.max(0, attrs.width ?? 0),
    height: Math.max(0, attrs.height ?? 0),
    fileId: uploaded ? src : undefined,
  };
};
