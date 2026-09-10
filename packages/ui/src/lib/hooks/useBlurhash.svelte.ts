import { captureException } from "@sentry/svelte";
import { drawBlurHash } from "./blurhash.ts";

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
      drawBlurHash(canvas, hash, pixelWidth, pixelHeight);
    } catch (error) {
      captureException(error);
    }
  });
};
