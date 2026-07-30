import { captureException } from "@sentry/svelte";
import { decodeBlurHash } from "fast-blurhash";

const BLURHASH_MAX_DIMENSION = 64;

export interface UseBlurhashOptions {
  canvas: HTMLCanvasElement | undefined;
  hash: string | undefined;
  width: number;
  height: number;
}

export const useBlurhash = (getOptions: () => UseBlurhashOptions) => {
  $effect(() => {
    const { canvas, hash, width, height } = getOptions();

    if (!canvas) return;
    if (!hash) return;
    if (!(Number.isFinite(width) && Number.isFinite(height))) return;
    if (width <= 0 || height <= 0) return;

    const scale = Math.min(1, BLURHASH_MAX_DIMENSION / Math.max(width, height));
    const pixelWidth = Math.max(1, Math.round(width * scale));
    const pixelHeight = Math.max(1, Math.round(height * scale));

    try {
      const pixels = decodeBlurHash(hash, pixelWidth, pixelHeight);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      const imageData = ctx.createImageData(pixelWidth, pixelHeight);
      imageData.data.set(pixels);
      ctx.putImageData(imageData, 0, 0);
    } catch (error) {
      captureException(error);
    }
  });
};
