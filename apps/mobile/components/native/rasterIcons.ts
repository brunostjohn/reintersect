import type { ImageRef } from "expo-image";
import type { NativeIconName } from "@/lib/nativeIcons.generated";
import { Effect, Schema } from "effect";
import { Image } from "expo-image";
import { PixelRatio } from "react-native";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";

class RasterIconLoadError extends Schema.TaggedError<RasterIconLoadError>()(
  "RasterIconLoadError",
  {},
) {}

export interface RasterIconSpec {
  readonly name: NativeIconName;
  readonly size: number;
  readonly color: string;
}

export const rasterIconKey = ({ name, size, color }: RasterIconSpec) => `${name}|${size}|${color}`;

const loadTinted = ({ name, size, color }: RasterIconSpec) => {
  const pixels = Math.round(size * PixelRatio.get());

  return Effect.tryPromise({
    try: () =>
      Image.loadAsync(NATIVE_ICONS[name], {
        maxHeight: pixels,
        maxWidth: pixels,
        tintColor: color,
      }),
    catch: () => new RasterIconLoadError(),
  }).pipe(Effect.withSpan("rasterIcons.load"));
};

class RasterIcons {
  readonly #images = new Map<string, ImageRef>();
  readonly #loading = new Set<string>();

  get = (spec: RasterIconSpec) => this.#images.get(rasterIconKey(spec));

  warm = (spec: RasterIconSpec) => {
    const key = rasterIconKey(spec);

    if (this.#images.has(key) || this.#loading.has(key)) return;
    this.#loading.add(key);
    Effect.runFork(
      loadTinted(spec).pipe(
        Effect.tap((image) => Effect.sync(() => this.#images.set(key, image))),
        Effect.catchTag("RasterIconLoadError", () => Effect.void),
        Effect.ensuring(Effect.sync(() => this.#loading.delete(key))),
      ),
    );
  };
}

export const rasterIcons = new RasterIcons();
