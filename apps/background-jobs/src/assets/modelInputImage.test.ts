import type { ModelInputFile } from "#assets/modelInputImage";
import type { AssetRuntimeUnavailableError } from "#assets/runtimeCheck";
import { describe, expect, it } from "@effect/vitest";
import { MissingObjectCause, S3Error } from "@reintersect/effect/errors";
import { LADDER_REVISION } from "@reintersect/effect/imageVariants";
import { S3Service } from "@reintersect/effect/services";
import { S3TestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import sharp from "sharp";
import { vi } from "vitest";
import { readModelInputImage } from "#assets/modelInputImage";

const runtime = vi.hoisted(() => ({ unavailable: false }));

vi.mock("#assets/runtimeCheck", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#assets/runtimeCheck")>();
  const unless = <A>(
    load: Effect.Effect<A, AssetRuntimeUnavailableError>,
    module: "sharp" | "unpdf",
  ) =>
    Effect.suspend(() =>
      runtime.unavailable ? Effect.fail(new actual.AssetRuntimeUnavailableError({ module })) : load,
    );

  return {
    ...actual,
    loadSharp: unless(actual.loadSharp, "sharp"),
    loadUnpdf: unless(actual.loadUnpdf, "unpdf"),
  };
});

const ORG_ID = "org-1";

const ORIGINAL_KEY = "org-1/uploads/photo.png";

const RUNG_KEY = "org-1/variants/file-1/w1536.jpeg";

const RUNG_BYTES = new Uint8Array([255, 216, 255, 224]);

const FILE: ModelInputFile = {
  id: "file-1",
  bucket: "aphrodite",
  objectUrl: ORIGINAL_KEY,
  mimeType: "image/png",
  fileSize: 1024,
  width: null,
  transformStatus: null,
  transformRevision: 0,
};

const CURRENT_LADDER = {
  transformStatus: "Completed",
  transformRevision: LADDER_REVISION,
} as const;

const makePng = (width: number) =>
  Effect.promise(() =>
    sharp(Buffer.alloc(width * 40 * 4, 90), { raw: { width, height: 40, channels: 4 } })
      .png()
      .toBuffer(),
  ).pipe(Effect.map((buffer) => new Uint8Array(buffer)));

const readMetadata = (bytes: Uint8Array) => Effect.promise(() => sharp(bytes).metadata());

const s3Layer = (objects: Readonly<Record<string, Uint8Array>>) => {
  const reads: Array<string> = [];
  const read = (key: string) =>
    Effect.sync(() => reads.push(key)).pipe(
      Effect.andThen(() => {
        const bytes = objects[key];

        return bytes === undefined
          ? Effect.fail(new S3Error({ cause: new MissingObjectCause({ message: "missing" }) }))
          : Effect.succeed(bytes);
      }),
    );
  const layer = Layer.effect(
    S3Service,
    Effect.map(S3Service, (s3) =>
      S3Service.make({
        ...s3,
        readAgentAttachment: read,
        readFile: ({ key }) => read(key),
      }),
    ),
  ).pipe(Layer.provide(S3TestLayer));

  return { layer, reads };
};

describe("readModelInputImage", () => {
  it.effect("reads the jpeg model rung of a transformed image", () => {
    const s3 = s3Layer({ [RUNG_KEY]: RUNG_BYTES });

    return Effect.gen(function* () {
      const result = yield* readModelInputImage({
        orgId: ORG_ID,
        file: { ...FILE, ...CURRENT_LADDER, width: 3000 },
      });

      expect(result).toStrictEqual({ bytes: RUNG_BYTES, mediaType: "image/jpeg" });
      expect(s3.reads).toStrictEqual([RUNG_KEY]);
    }).pipe(Effect.provide(s3.layer));
  });

  it.effect("downscales inline when the model rung is missing", () =>
    Effect.gen(function* () {
      const png = yield* makePng(900);
      const s3 = s3Layer({ [ORIGINAL_KEY]: png });

      const result = yield* readModelInputImage({
        orgId: ORG_ID,
        file: { ...FILE, ...CURRENT_LADDER, width: 900 },
      }).pipe(Effect.provide(s3.layer));
      const metadata = yield* readMetadata(result.bytes);

      expect(s3.reads).toStrictEqual(["org-1/variants/file-1/w900.jpeg", ORIGINAL_KEY]);
      expect(result.mediaType).toBe("image/jpeg");
      expect(metadata).toMatchObject({ format: "jpeg", width: 900 });
    }),
  );

  it.effect("downscales inline when the row was completed under an older ladder revision", () =>
    Effect.gen(function* () {
      const png = yield* makePng(900);
      const s3 = s3Layer({ [RUNG_KEY]: RUNG_BYTES, [ORIGINAL_KEY]: png });

      const result = yield* readModelInputImage({
        orgId: ORG_ID,
        file: { ...FILE, width: 900, transformStatus: "Completed", transformRevision: 0 },
      }).pipe(Effect.provide(s3.layer));
      const metadata = yield* readMetadata(result.bytes);

      expect(s3.reads).toStrictEqual([ORIGINAL_KEY]);
      expect(metadata).toMatchObject({ format: "jpeg", width: 900 });
    }),
  );

  it.effect("downscales a wide png to the model input width as jpeg", () =>
    Effect.gen(function* () {
      const png = yield* makePng(3000);
      const s3 = s3Layer({ [ORIGINAL_KEY]: png });

      const result = yield* readModelInputImage({ orgId: ORG_ID, file: FILE }).pipe(
        Effect.provide(s3.layer),
      );
      const metadata = yield* readMetadata(result.bytes);

      expect(s3.reads).toStrictEqual([ORIGINAL_KEY]);
      expect(result.mediaType).toBe("image/jpeg");
      expect(metadata).toMatchObject({ format: "jpeg", width: 1536, hasAlpha: false });
    }),
  );

  it.effect("never enlarges a narrow png", () =>
    Effect.gen(function* () {
      const png = yield* makePng(500);
      const s3 = s3Layer({ [ORIGINAL_KEY]: png });

      const result = yield* readModelInputImage({ orgId: ORG_ID, file: FILE }).pipe(
        Effect.provide(s3.layer),
      );
      const metadata = yield* readMetadata(result.bytes);

      expect(metadata).toMatchObject({ format: "jpeg", width: 500 });
    }),
  );

  it.effect("returns non-raster images unchanged", () => {
    const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>");
    const s3 = s3Layer({ [ORIGINAL_KEY]: svg });

    return Effect.gen(function* () {
      const result = yield* readModelInputImage({
        orgId: ORG_ID,
        file: { ...FILE, ...CURRENT_LADDER, mimeType: "image/svg+xml", width: 3000 },
      });

      expect(result).toStrictEqual({ bytes: svg, mediaType: "image/svg+xml" });
      expect(s3.reads).toStrictEqual([ORIGINAL_KEY]);
    }).pipe(Effect.provide(s3.layer));
  });

  it.effect("returns the original bytes when the image runtime is unavailable", () =>
    Effect.gen(function* () {
      const png = yield* makePng(3000);
      const s3 = s3Layer({ [ORIGINAL_KEY]: png });
      runtime.unavailable = true;

      const result = yield* readModelInputImage({ orgId: ORG_ID, file: FILE }).pipe(
        Effect.provide(s3.layer),
        Effect.ensuring(Effect.sync(() => (runtime.unavailable = false))),
      );

      expect(result).toStrictEqual({ bytes: png, mediaType: "image/png" });
    }),
  );

  it.effect("returns the original bytes when they cannot be decoded", () => {
    const broken = new Uint8Array([137, 80, 78, 71]);
    const s3 = s3Layer({ [ORIGINAL_KEY]: broken });

    return Effect.gen(function* () {
      const result = yield* readModelInputImage({ orgId: ORG_ID, file: FILE });

      expect(result).toStrictEqual({ bytes: broken, mediaType: "image/png" });
    }).pipe(Effect.provide(s3.layer));
  });

  it.effect("fails when the original object is missing", () => {
    const s3 = s3Layer({});

    return Effect.gen(function* () {
      const error = yield* Effect.flip(readModelInputImage({ orgId: ORG_ID, file: FILE }));

      expect(error.cause._tag).toBe("MissingObjectCause");
    }).pipe(Effect.provide(s3.layer));
  });
});
