import { captureException } from "@sentry/sveltekit";
import { decodeBlurHash } from "fast-blurhash";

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
    if (width <= 0 || height <= 0) return;

    try {
      const pixels = decodeBlurHash(hash, width, height);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      canvas.width = width;
      canvas.height = height;
      const imageData = ctx.createImageData(width, height);
      imageData.data.set(pixels);
      ctx.putImageData(imageData, 0, 0);
    } catch (error) {
      captureException(error);
    }
  });
};
