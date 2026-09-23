import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import sharp from "sharp";
import { makeThumbnail, THUMBNAIL_MAX_EDGE } from "#assets/thumbnail";

interface PngOptions {
  readonly width: number;
  readonly height: number;
}

const makePng = ({ width, height }: PngOptions) =>
  Effect.promise(() =>
    sharp(Buffer.alloc(width * height * 3, 180), { raw: { width, height, channels: 3 } })
      .withMetadata({ exif: { IFD0: { Copyright: "fixture" } } })
      .png()
      .toBuffer(),
  ).pipe(Effect.map((buffer) => new Uint8Array(buffer)));

const readMetadata = (bytes: Uint8Array) => Effect.promise(() => sharp(bytes).metadata());

describe("makeThumbnail", () => {
  it.effect("shrinks the long edge to the cap as JPEG without metadata", () =>
    Effect.gen(function* () {
      const png = yield* makePng({ width: 2400, height: 1200 });

      const thumbnail = yield* makeThumbnail(png);
      const metadata = yield* readMetadata(thumbnail.bytes);

      expect(thumbnail.width).toBe(THUMBNAIL_MAX_EDGE);
      expect(thumbnail.height).toBe(512);
      expect(metadata.format).toBe("jpeg");
      expect(metadata.width).toBe(THUMBNAIL_MAX_EDGE);
      expect(metadata.exif).toBeUndefined();
    }),
  );

  it.effect("does not enlarge small images", () =>
    Effect.gen(function* () {
      const png = yield* makePng({ width: 200, height: 300 });

      const thumbnail = yield* makeThumbnail(png);

      expect(thumbnail.width).toBe(200);
      expect(thumbnail.height).toBe(300);
    }),
  );

  it.effect("fails with a safe tagged error for bytes that are not an image", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(makeThumbnail(new TextEncoder().encode("not an image")));

      expect(error._tag).toBe("ThumbnailError");
    }),
  );
});
