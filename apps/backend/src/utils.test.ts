import { FileSystem } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { BadRequestError } from "@reintersect/effect/errors";
import { S3Test, S3TestLayer } from "@reintersect/effect/test";
import { Effect, Exit, Layer } from "effect";
import { vi } from "vitest";
import { uploadUserImage } from "#utils";

vi.mock("#db", () => ({ createRedis: () => undefined, redis: undefined }));

const USER_ID = "user-1";

const TestLayer = Layer.mergeAll(
  S3TestLayer,
  FileSystem.layerNoop({ readFile: () => Effect.succeed(new Uint8Array([1, 2, 3])) }),
);

describe("uploadUserImage", () => {
  it.effect("rejects a non-raster part without uploading it", () =>
    Effect.gen(function* () {
      const s3 = yield* S3Test;

      const exit = yield* Effect.exit(
        uploadUserImage({ contentType: "text/html", path: "/tmp/avatar" }, USER_ID),
      );

      expect(exit).toStrictEqual(
        Exit.fail(
          new BadRequestError({
            message: "Only JPEG, PNG, WebP, GIF and AVIF images are supported",
          }),
        ),
      );
      expect(yield* s3.getUploadedFiles).toEqual([]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("stores a raster part under the user prefix with its normalized type", () =>
    Effect.gen(function* () {
      const s3 = yield* S3Test;

      const key = yield* uploadUserImage(
        { contentType: "IMAGE/PNG", path: "/tmp/avatar" },
        USER_ID,
      );

      const [uploaded] = yield* s3.getUploadedFiles;

      expect(key).toMatch(new RegExp(`^userProfiles/${USER_ID}/[a-z0-9]+\\.png$`));
      expect(uploaded?.key).toBe(key);
      expect(uploaded?.contentType).toBe("image/png");
    }).pipe(Effect.provide(TestLayer)),
  );
});
