import { isBlurhashValid } from "blurhash";
import { decodeBlurHash as decodeFastBlurHash } from "fast-blurhash";

export const decodeBlurHash = (hash: string, width: number, height: number) => {
  if (!isBlurhashValid(hash).result) return undefined;

  return decodeFastBlurHash(hash, width, height);
};

export const drawBlurHash = (
  canvas: HTMLCanvasElement,
  hash: string,
  width: number,
  height: number,
) => {
  const pixels = decodeBlurHash(hash, width, height);
  if (!pixels) return;

  const context = canvas.getContext("2d");
  if (!context) return;

  canvas.width = width;
  canvas.height = height;
  const imageData = context.createImageData(width, height);
  imageData.data.set(pixels);
  context.putImageData(imageData, 0, 0);
};
