import type { HTMLImgAttributes } from "svelte/elements";

export type ExperimentalGeneratedImage = {
  base64: string;
  uint8Array?: Uint8Array;
  mediaType?: string;
};

export type ImageProps = ExperimentalGeneratedImage &
  HTMLImgAttributes & {
    ref?: HTMLImageElement | null;
    class?: string;
  };
