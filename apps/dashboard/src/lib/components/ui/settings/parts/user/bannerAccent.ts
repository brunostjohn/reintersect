import { bannerAccentFromPixels, NEUTRAL_BANNER_ACCENT } from "@reintersect/effect/schema";
import { Effect } from "effect";

const SAMPLE_WIDTH = 40;
const SAMPLE_HEIGHT = 16;

const readPixels = (bitmap: ImageBitmap) => {
  const context = new OffscreenCanvas(SAMPLE_WIDTH, SAMPLE_HEIGHT).getContext("2d");

  context?.drawImage(bitmap, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);

  return context?.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT).data ?? [];
};

export const sampleBannerAccent = (blob: Blob) =>
  Effect.acquireUseRelease(
    Effect.tryPromise(() => createImageBitmap(blob)),
    (bitmap) => Effect.try(() => readPixels(bitmap)),
    (bitmap) => Effect.sync(() => bitmap.close()),
  ).pipe(
    Effect.map(bannerAccentFromPixels),
    Effect.orElseSucceed(() => NEUTRAL_BANNER_ACCENT),
    Effect.withSpan("profile.sampleBannerAccent"),
  );
