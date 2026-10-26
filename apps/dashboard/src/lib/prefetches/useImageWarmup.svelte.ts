import type { WarmImage } from "./types";
import { Effect } from "effect";
import { Debounced } from "runed";
import { devicePixelRatio, innerWidth } from "svelte/reactivity/window";
import { warmImages } from "./imageWarmup";

export const useImageWarmup = (images: () => readonly WarmImage[]) => {
  const viewport = new Debounced(
    () => ({
      viewportWidth: innerWidth.current ?? 0,
      pixelRatio: devicePixelRatio.current ?? 1,
    }),
    250,
  );

  $effect(() => {
    Effect.runFork(
      warmImages({
        images: images(),
        ...viewport.current,
      }),
    );
  });
};
