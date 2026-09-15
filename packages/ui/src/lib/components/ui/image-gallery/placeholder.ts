import type { GalleryItem } from "./types.ts";
import { decodeBlurHash } from "#lib/hooks/blurhash.js";

const placeholders = new WeakMap<HTMLElement, { signature: string; src: string }>();
const PLACEHOLDER_SIZE = 32;

const placeholderDimensions = (width: number, height: number) => {
  if (!(Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0))
    return { width: PLACEHOLDER_SIZE, height: PLACEHOLDER_SIZE };

  const scale = PLACEHOLDER_SIZE / Math.max(width, height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
};

const canvasSource = (
  dimensions: Pick<GalleryItem, "width" | "height">,
  draw: (context: CanvasRenderingContext2D) => void,
) => {
  const canvas = document.createElement("canvas");
  canvas.width = dimensions.width;
  canvas.height = dimensions.height;
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  draw(context);
  return canvas.toDataURL();
};

const blurhashPlaceholder = (
  hash: string | null | undefined,
  dimensions: Pick<GalleryItem, "width" | "height">,
) => {
  if (!hash) return undefined;
  const decodedPixels = decodeBlurHash(hash, dimensions.width, dimensions.height);
  if (!decodedPixels) return undefined;

  return canvasSource(dimensions, (context) => {
    const imageData = context.createImageData(dimensions.width, dimensions.height);
    imageData.data.set(decodedPixels);
    context.putImageData(imageData, 0, 0);
  });
};

export const galleryPlaceholder = (image: GalleryItem) => {
  const thumbnail = image.element.querySelector("img");
  const loaded = thumbnail?.complete && thumbnail.naturalWidth > 0;
  if (loaded) return thumbnail.currentSrc || thumbnail.src;

  const dimensions = placeholderDimensions(image.width, image.height);
  const signature = `blurhash:${image.blurhash}:${dimensions.width}x${dimensions.height}`;
  const cached = placeholders.get(image.element);
  if (cached?.signature === signature) return cached.src;

  const src = blurhashPlaceholder(image.blurhash, dimensions);
  if (!src) return thumbnail?.currentSrc || thumbnail?.src;
  placeholders.set(image.element, { signature, src });
  return src;
};
