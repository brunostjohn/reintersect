import type { AssetRuntimeUnavailableError } from "#assets/runtimeCheck";
import { describe, expect, it } from "@effect/vitest";
import { ImageTransformError } from "@reintersect/effect/errors";
import { ImageTransform } from "@reintersect/effect/services";
import { Effect } from "effect";
import sharp from "sharp";
import { afterEach, vi } from "vitest";
import { SharpImageTransformLive } from "./imageTransform";

const runtime = vi.hoisted(() => ({ unavailable: false }));

vi.mock("#assets/runtimeCheck", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#assets/runtimeCheck")>();
  const unless = <A>(load: Effect.Effect<A, AssetRuntimeUnavailableError>) =>
    Effect.suspend(() =>
      runtime.unavailable
        ? Effect.fail(new actual.AssetRuntimeUnavailableError({ module: "sharp" }))
        : load,
    );

  return { ...actual, loadSharp: unless(actual.loadSharp) };
});

const RED = { r: 200, g: 30, b: 58 };
const BLUE = { r: 30, g: 58, b: 200 };

const solid = (width: number, height: number, background = RED) =>
  sharp({ create: { width, height, channels: 3, background } });

const toBytes = (buffer: Promise<Buffer>) =>
  Effect.promise(() => buffer).pipe(Effect.map((bytes) => Uint8Array.from(bytes)));

const twoFrameSheet = solid(40, 40)
  .composite([{ input: { create: { width: 40, height: 20, channels: 3, background: BLUE } } }])
  .raw()
  .toBuffer();

const animated = (format: "gif" | "webp") =>
  toBytes(
    twoFrameSheet.then((frames) =>
      sharp(frames, { raw: { width: 40, height: 40, channels: 3, pageHeight: 20 } })
        .toFormat(format, { loop: 0, delay: [100, 100] })
        .toBuffer(),
    ),
  );

const stillPng = toBytes(solid(40, 20).png().toBuffer());

const wideStillPng = toBytes(solid(300, 100).png().toBuffer());

const squarePng = toBytes(solid(10, 10).png().toBuffer());

const rotatedJpeg = toBytes(solid(40, 20).withMetadata({ orientation: 6 }).jpeg().toBuffer());

const oversizedSvg = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg" width="10000" height="10000"></svg>',
);

const undecodableBytes = new TextEncoder().encode("nonsense");

const tinySvg = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 8" width="16" height="8"><rect width="16" height="8" fill="#c81e3a"/></svg>',
);

const provideLive = <A, E>(effect: Effect.Effect<A, E, ImageTransform>) =>
  effect.pipe(Effect.provide(SharpImageTransformLive));

afterEach(() => {
  runtime.unavailable = false;
});

describe("SharpImageTransformLive", () => {
  it.effect("probes a still image as a single page", () =>
    provideLive(
      Effect.gen(function* () {
        const images = yield* ImageTransform;

        const probe = yield* images.probe(yield* stillPng);

        expect(probe).toEqual({ width: 40, height: 20, format: "png", animated: false, pages: 1 });
      }),
    ),
  );

  it.effect.each(["gif", "webp"] as const)(
    "probes an animated %s with its per-frame height",
    (format) =>
      provideLive(
        Effect.gen(function* () {
          const images = yield* ImageTransform;

          const probe = yield* images.probe(yield* animated(format));

          expect(probe).toEqual({ width: 40, height: 20, format, animated: true, pages: 2 });
        }),
      ),
  );

  it.effect("probes an EXIF-rotated jpeg with its displayed dimensions", () =>
    provideLive(
      Effect.gen(function* () {
        const images = yield* ImageTransform;

        const probe = yield* images.probe(yield* rotatedJpeg);

        expect(probe).toEqual({ width: 20, height: 40, format: "jpeg", animated: false, pages: 1 });
      }),
    ),
  );

  it.effect("rejects inputs beyond the pixel limit", () =>
    provideLive(
      Effect.gen(function* () {
        const images = yield* ImageTransform;

        const error = yield* Effect.flip(images.probe(oversizedSvg));

        expect(error).toBeInstanceOf(ImageTransformError);
        expect(error.cause._tag).toBe("ImageProbeCause");
      }),
    ),
  );

  it.effect("rasterises a vector into a square transparent png", () =>
    provideLive(
      Effect.gen(function* () {
        const images = yield* ImageTransform;

        const raster = yield* images.rasterizeVector({ source: tinySvg, size: 128 });
        const metadata = yield* Effect.promise(() => sharp(raster.data).metadata());
        const { data: pixels } = yield* Effect.promise(() =>
          sharp(raster.data).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
        );

        expect(raster).toMatchObject({ width: 128, height: 128, contentType: "image/png" });
        expect(metadata).toMatchObject({ format: "png", width: 128, height: 128, hasAlpha: true });
        expect(pixels[3]).toBe(0);
        expect(pixels[(64 * 128 + 64) * 4 + 3]).toBe(255);
      }),
    ),
  );

  it.effect("refuses to rasterise a vector that declares an absurd size", () =>
    provideLive(
      Effect.gen(function* () {
        const images = yield* ImageTransform;

        const error = yield* Effect.flip(
          images.rasterizeVector({ source: oversizedSvg, size: 128 }),
        );

        expect(error).toBeInstanceOf(ImageTransformError);
        expect(error.cause._tag).toBe("ImageEncodeCause");
      }),
    ),
  );

  it.effect.each(["avif", "webp", "jpeg"] as const)(
    "renders a still %s variant at the requested width",
    (format) =>
      provideLive(
        Effect.gen(function* () {
          const images = yield* ImageTransform;

          const variant = yield* images.renderVariant({
            source: yield* stillPng,
            width: 20,
            format,
            animated: false,
            fit: "width",
          });

          expect(variant).toMatchObject({
            width: 20,
            height: 10,
            format,
            contentType: `image/${format}`,
            animated: false,
          });
          expect(variant.byteLength).toBeGreaterThan(0);
          expect(variant.data.byteLength).toBe(variant.byteLength);
        }),
      ),
  );

  it.effect("upscales when the requested width exceeds the source", () =>
    provideLive(
      Effect.gen(function* () {
        const images = yield* ImageTransform;

        const variant = yield* images.renderVariant({
          source: yield* stillPng,
          width: 80,
          format: "webp",
          animated: false,
          fit: "width",
        });

        expect(variant).toMatchObject({ width: 80, height: 40 });
      }),
    ),
  );

  it.effect("orients an EXIF-rotated jpeg before resizing", () =>
    provideLive(
      Effect.gen(function* () {
        const images = yield* ImageTransform;

        const variant = yield* images.renderVariant({
          source: yield* rotatedJpeg,
          width: 10,
          format: "jpeg",
          animated: false,
          fit: "width",
        });

        expect(variant).toMatchObject({ width: 10, height: 20 });
      }),
    ),
  );

  it.effect("keeps every frame of an animated source in the webp rendition", () =>
    provideLive(
      Effect.gen(function* () {
        const images = yield* ImageTransform;

        const variant = yield* images.renderVariant({
          source: yield* animated("gif"),
          width: 20,
          format: "webp",
          animated: true,
          fit: "width",
        });

        expect(variant).toMatchObject({ width: 20, height: 10, animated: true });

        const probe = yield* images.probe(variant.data);

        expect(probe).toEqual({ width: 20, height: 10, format: "webp", animated: true, pages: 2 });
      }),
    ),
  );

  it.effect("renders a single-page jpeg poster from an animated source", () =>
    provideLive(
      Effect.gen(function* () {
        const images = yield* ImageTransform;

        const variant = yield* images.renderVariant({
          source: yield* animated("gif"),
          width: 20,
          format: "jpeg",
          animated: false,
          fit: "width",
        });

        expect(variant).toMatchObject({ height: 10, animated: false });

        const probe = yield* images.probe(variant.data);

        expect(probe).toEqual({ width: 20, height: 10, format: "jpeg", animated: false, pages: 1 });
      }),
    ),
  );

  it.effect("fits a wide still inside the square rung and keeps its aspect ratio", () =>
    provideLive(
      Effect.gen(function* () {
        const images = yield* ImageTransform;

        const variant = yield* images.renderVariant({
          source: yield* wideStillPng,
          width: 32,
          format: "webp",
          animated: false,
          fit: "inside",
        });

        expect(variant.width).toBe(32);
        expect(variant.height).toBeLessThanOrEqual(32);
        expect(Math.abs(variant.width / variant.height - 3)).toBeLessThan(0.3);
      }),
    ),
  );

  it.effect("never upscales a source smaller than the inside rung", () =>
    provideLive(
      Effect.gen(function* () {
        const images = yield* ImageTransform;

        const variant = yield* images.renderVariant({
          source: yield* stillPng,
          width: 128,
          format: "webp",
          animated: false,
          fit: "inside",
        });

        expect(variant).toMatchObject({ width: 40, height: 20 });
      }),
    ),
  );

  it.effect("keeps every frame of an animated source fitted inside the rung", () =>
    provideLive(
      Effect.gen(function* () {
        const images = yield* ImageTransform;

        const variant = yield* images.renderVariant({
          source: yield* animated("gif"),
          width: 32,
          format: "webp",
          animated: true,
          fit: "inside",
        });

        const probe = yield* images.probe(variant.data);

        expect(variant.animated).toBe(true);
        expect(probe.pages).toBeGreaterThan(1);
        expect(probe.width).toBeLessThanOrEqual(32);
        expect(probe.height).toBeLessThanOrEqual(32);
      }),
    ),
  );

  it.effect("reads raw rgba pixels without upscaling a small source", () =>
    provideLive(
      Effect.gen(function* () {
        const images = yield* ImageTransform;

        const sample = yield* images.readRgba(yield* squarePng, { maxSize: 200 });

        expect(sample).toMatchObject({ width: 10, height: 10 });
        expect(sample.pixels.length).toBe(sample.width * sample.height * 4);
        expect(Array.from(sample.pixels.subarray(0, 4))).toEqual([RED.r, RED.g, RED.b, 255]);
      }),
    ),
  );

  it.effect("reads raw rgba pixels fitted inside the sample size", () =>
    provideLive(
      Effect.gen(function* () {
        const images = yield* ImageTransform;

        const sample = yield* images.readRgba(yield* wideStillPng, { maxSize: 30 });

        expect(sample.width).toBeLessThanOrEqual(30);
        expect(sample.height).toBeLessThanOrEqual(30);
        expect(sample.pixels.length).toBe(sample.width * sample.height * 4);
      }),
    ),
  );

  it.effect("encodes a deterministic blurhash", () =>
    provideLive(
      Effect.gen(function* () {
        const images = yield* ImageTransform;
        const source = yield* stillPng;

        const first = yield* images.encodeBlurhash(source);
        const second = yield* images.encodeBlurhash(source);

        expect(first).toBe(second);
        expect(first.length).toBeGreaterThanOrEqual(6);
      }),
    ),
  );

  it.effect("fails to probe bytes that no decoder recognizes", () =>
    provideLive(
      Effect.gen(function* () {
        const images = yield* ImageTransform;

        const error = yield* Effect.flip(images.probe(undecodableBytes));

        expect(error.cause._tag).toBe("ImageProbeCause");
      }),
    ),
  );

  it.effect("fails to render, hash or read bytes that no decoder recognizes", () =>
    provideLive(
      Effect.gen(function* () {
        const images = yield* ImageTransform;

        const renderError = yield* Effect.flip(
          images.renderVariant({
            source: undecodableBytes,
            width: 20,
            format: "webp",
            animated: false,
            fit: "width",
          }),
        );
        const hashError = yield* Effect.flip(images.encodeBlurhash(undecodableBytes));
        const rgbaError = yield* Effect.flip(images.readRgba(undecodableBytes, { maxSize: 200 }));

        expect(renderError.cause._tag).toBe("ImageEncodeCause");
        expect(hashError.cause._tag).toBe("ImageEncodeCause");
        expect(rgbaError.cause._tag).toBe("ImageEncodeCause");
      }),
    ),
  );

  it.effect("reports an unavailable sharp runtime", () =>
    provideLive(
      Effect.gen(function* () {
        const images = yield* ImageTransform;
        const source = yield* stillPng;

        runtime.unavailable = true;

        const error = yield* Effect.flip(images.probe(source));

        expect(error.cause).toMatchObject({
          _tag: "ImageRuntimeUnavailableCause",
          module: "sharp",
        });
      }),
    ),
  );
});
