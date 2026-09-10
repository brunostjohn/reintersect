import type { GalleryItem } from "./types.ts";
import { Array, Effect, Option, Schema } from "effect";

class GalleryImageLoadError extends Schema.TaggedError<GalleryImageLoadError>()(
  "GalleryImageLoadError",
  {},
) {}

const loadDimensions = (item: GalleryItem) =>
  Effect.async<GalleryItem, GalleryImageLoadError>((resume) => {
    const image = new Image();
    image.onload = () =>
      resume(
        Effect.succeed({
          ...item,
          width: image.naturalWidth,
          height: image.naturalHeight,
        }),
      );
    image.onerror = () => resume(Effect.fail(new GalleryImageLoadError()));
    image.src = item.src;

    return Effect.sync(() => {
      image.onload = null;
      image.onerror = null;
      image.removeAttribute("src");
    });
  }).pipe(
    Effect.timeoutFail({ duration: "10 seconds", onTimeout: () => new GalleryImageLoadError() }),
    Effect.catchTag("GalleryImageLoadError", () =>
      Effect.succeed({ ...item, width: 1, height: 1, failed: true }),
    ),
  );

const finitePositive = Schema.Finite.pipe(Schema.positive());
export const hasImageDimensions: (image: GalleryItem) => boolean = Schema.is(
  Schema.Struct({ width: finitePositive, height: finitePositive }),
);

export const galleryImageLoadWindow = (images: readonly GalleryItem[], activeIndex: number) => {
  if (!images[activeIndex]) return [];

  return Array.filterMap(
    Array.dedupe([
      activeIndex,
      (activeIndex - 1 + images.length) % images.length,
      (activeIndex + 1) % images.length,
    ]),
    (index) => Option.fromNullable(images[index]),
  );
};

export const prepareGalleryImage = (item: GalleryItem) =>
  hasImageDimensions(item) ? Effect.succeed(item) : loadDimensions(item);
