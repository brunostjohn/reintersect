import { Effect } from "effect";
import { GENERATED_BANNER_CACHE_NAME, isGeneratedBannerRequest } from "./runtimeImageCache";

export const evictFailedGeneratedBanner = (src: string) =>
  Effect.suspend(() => {
    if (
      !(
        globalThis.caches &&
        URL.canParse(src) &&
        isGeneratedBannerRequest({ request: { destination: "image" }, url: new URL(src) })
      )
    )
      return Effect.void;

    return Effect.tryPromise(async () => {
      const cache = await caches.open(GENERATED_BANNER_CACHE_NAME);
      await cache.delete(src);
    }).pipe(Effect.catchTag("UnknownException", () => Effect.void));
  });
