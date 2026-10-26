import type { WarmImage } from "./types";
import { Cache, Data, Duration, Effect, Exit, Option } from "effect";
import { evictFailedGeneratedBanner } from "$lib/pwa/generatedBannerCache";

interface WarmImagesOptions {
  readonly images: readonly WarmImage[];
  readonly viewportWidth: number;
  readonly pixelRatio: number;
}

export const makeImageWarmup = Effect.gen(function* () {
  const downloads = yield* Effect.makeSemaphore(4);

  const warmedImages = yield* Cache.makeWith({
    capacity: 1000,
    timeToLive: (exit: Exit.Exit<boolean>) =>
      Exit.isSuccess(exit) && exit.value ? Duration.days(3) : Duration.seconds(5),
    lookup: (
      request: WarmImage & { readonly viewportWidth: number; readonly pixelRatio: number },
    ) =>
      downloads.withPermits(1)(
        Effect.async<boolean>((resume) => {
          const picture = document.createElement("picture");
          const image = document.createElement("img");
          const finish = (loaded: boolean) => {
            image.onload = null;
            image.onerror = null;
            resume(
              loaded
                ? Effect.succeed(true)
                : Effect.as(evictFailedGeneratedBanner(image.src), false),
            );
          };
          image.onload = () => finish(true);
          image.onerror = () => finish(false);
          image.fetchPriority = "low";
          image.loading = "eager";

          for (const candidate of request.sources ?? []) {
            const source = document.createElement("source");
            source.type = candidate.type;
            source.srcset = candidate.srcset;
            source.sizes = request.sizes ?? "100vw";
            picture.append(source);
          }
          picture.append(image);
          if (request.sizes) image.sizes = request.sizes;
          if (request.srcset) image.srcset = request.srcset;
          image.src = request.src;

          return Effect.sync(() => {
            image.onload = null;
            image.onerror = null;
            picture.replaceChildren();
            image.removeAttribute("srcset");
            image.removeAttribute("src");
          });
        }).pipe(Effect.timeoutOption("30 seconds"), Effect.map(Option.getOrElse(() => false))),
      ),
  });

  return ({ images, viewportWidth, pixelRatio }: WarmImagesOptions) =>
    Effect.forEach(
      images,
      (image) => {
        const responsive = Boolean(image.srcset || image.sources?.length);

        return warmedImages.get(
          Data.struct({
            ...image,
            sources: Data.array((image.sources ?? []).map((source) => Data.struct(source))),
            viewportWidth: responsive ? viewportWidth : 0,
            pixelRatio: responsive ? pixelRatio : 0,
          }),
        );
      },
      { concurrency: 4, discard: true },
    );
});

export const warmImages = Effect.runSync(makeImageWarmup);
