import { RateLimiter } from "@effect/experimental";
import { HttpLayerRouter } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { GenericS3ErrorCause, MissingObjectCause, S3Error } from "@reintersect/effect/errors";
import { LADDER_REVISION } from "@reintersect/effect/imageVariants";
import { S3Service } from "@reintersect/effect/services";
import { assetThumbnailPath, assetThumbnailToken } from "@reintersect/effect/utils";
import {
  Array,
  ConfigProvider,
  Context,
  Effect,
  Layer,
  Option,
  Order,
  Redacted,
  Ref,
} from "effect";
import { createFileUpload, createServerTestLayer } from "#__test__/index";
import { AssetThumbnailRoute } from "#routes/assetThumbnail";

const SIGNING_SECRET = "asset-thumbnail-test-secret";
const THUMBNAIL_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);

const createTestLayer = () =>
  Layer.mergeAll(
    createServerTestLayer({ seed: true }),
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
  );

const signedPath = (fileUploadId: string) =>
  assetThumbnailPath(
    fileUploadId,
    assetThumbnailToken({ secret: Redacted.make(SIGNING_SECRET), fileUploadId }),
  );

const createImageWithThumbnail = Effect.fn("test.createImageWithThumbnail")(function* (
  thumbnailKey: string | null,
) {
  const db = yield* PrismaService;

  const file = yield* createFileUpload({ fileName: "photo.png", mimeType: "image/png" });

  yield* db.fileUploadDerivative.create({ data: { fileUploadId: file.id, thumbnailKey } });

  return file;
});

const createRenderedPdf = (overrides: Parameters<typeof createFileUpload>[0] = {}) =>
  createFileUpload({
    transformStatus: "Completed",
    transformRevision: LADDER_REVISION,
    ...overrides,
  });

const makeThumbnailClient = Effect.fn("test.makeThumbnailClient")(function* (
  read: Effect.Effect<Uint8Array, S3Error> = Effect.succeed(THUMBNAIL_BYTES),
) {
  const s3 = yield* S3Service;
  const reads = yield* Ref.make<ReadonlyArray<string>>(Array.empty());
  const services = yield* Effect.context<PrismaService | RateLimiter.RateLimiter>();

  const context = Context.add(services, S3Service, {
    ...s3,
    readFile: ({ key }) => Ref.update(reads, Array.append(key)).pipe(Effect.zipRight(read)),
  });
  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    Layer.merge(
      HttpLayerRouter.addAll([AssetThumbnailRoute]),
      Layer.setConfigProvider(
        ConfigProvider.fromMap(new Map([["ASSET_THUMBNAIL_SIGNING_SECRET", SIGNING_SECRET]])),
      ),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return {
    reads: Ref.get(reads),
    get: (path: string) =>
      Effect.promise(() => handler(new Request(`http://localhost${path}`), context)),
  };
});

describe("asset thumbnail route", () => {
  it.scoped(
    "serves the derivative thumbnail under an immutable cache policy",
    Effect.fn(function* () {
      const client = yield* makeThumbnailClient();
      const thumbnailKey = `thumbnails/${createId()}.jpg`;

      const file = yield* createImageWithThumbnail(thumbnailKey);
      const response = yield* client.get(signedPath(file.id));
      const body = yield* Effect.promise(() => response.arrayBuffer());

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/jpeg");
      expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
      expect(response.headers.get("content-length")).toBe(String(THUMBNAIL_BYTES.byteLength));
      expect(new Uint8Array(body)).toEqual(THUMBNAIL_BYTES);
      expect(yield* client.reads).toEqual([thumbnailKey]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "serves the derived thumbnail of a video upload",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeThumbnailClient();
      const thumbnailKey = `thumbnails/${createId()}.jpg`;

      const file = yield* createFileUpload({ fileName: "clip.mp4", mimeType: "video/mp4" });
      yield* db.fileUploadDerivative.create({ data: { fileUploadId: file.id, thumbnailKey } });
      const response = yield* client.get(signedPath(file.id));

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/jpeg");
      expect(yield* client.reads).toEqual([thumbnailKey]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "refuses a token signed for another file",
    Effect.fn(function* () {
      const client = yield* makeThumbnailClient();

      const file = yield* createImageWithThumbnail(`thumbnails/${createId()}.jpg`);
      const other = yield* createImageWithThumbnail(`thumbnails/${createId()}.jpg`);
      const [, , , , token = ""] = signedPath(other.id).split("/");
      const response = yield* client.get(`/asset/thumb/${file.id}/${token}`);

      expect(response.status).toBe(404);
      expect(yield* client.reads).toEqual([]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "returns not found when no thumbnail was derived",
    Effect.fn(function* () {
      const client = yield* makeThumbnailClient();

      const file = yield* createImageWithThumbnail(null);
      const bare = yield* createFileUpload({ fileName: "bare.png", mimeType: "image/png" });
      const missingDerivative = yield* client.get(signedPath(file.id));
      const missingRow = yield* client.get(signedPath(bare.id));

      expect(missingDerivative.status).toBe(404);
      expect(missingRow.status).toBe(404);
      expect(yield* client.reads).toEqual([]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "serves the jpeg rung of a completed PDF render",
    Effect.fn(function* () {
      const client = yield* makeThumbnailClient();

      const wide = yield* createRenderedPdf({ width: 2480 });
      const narrow = yield* createRenderedPdf({ width: 900 });
      const wideResponse = yield* client.get(signedPath(wide.id));
      const narrowResponse = yield* client.get(signedPath(narrow.id));

      expect(wideResponse.status).toBe(200);
      expect(wideResponse.headers.get("content-type")).toBe("image/jpeg");
      expect(narrowResponse.status).toBe(200);
      expect(yield* client.reads).toEqual([
        `${REINTERSECT_ORG_ID}/variants/${wide.id}/w1536.jpeg`,
        `${REINTERSECT_ORG_ID}/variants/${narrow.id}/w900.jpeg`,
      ]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "returns not found for a PDF whose render is pending or from an older ladder",
    Effect.fn(function* () {
      const client = yield* makeThumbnailClient();

      const pending = yield* createRenderedPdf({ width: 1200, transformStatus: "Pending" });
      const stale = yield* createRenderedPdf({ width: 1200, transformRevision: 0 });
      const pendingResponse = yield* client.get(signedPath(pending.id));
      const staleResponse = yield* client.get(signedPath(stale.id));

      expect(pendingResponse.status).toBe(404);
      expect(staleResponse.status).toBe(404);
      expect(yield* client.reads).toEqual([]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "never renders a thumbnail key for a completed non-transformable upload",
    Effect.fn(function* () {
      const client = yield* makeThumbnailClient();

      const file = yield* createFileUpload({
        fileName: "memo.mp3",
        mimeType: "audio/mpeg",
        width: 1200,
        transformStatus: "Completed",
        transformRevision: LADDER_REVISION,
      });
      const response = yield* client.get(signedPath(file.id));

      expect(response.status).toBe(404);
      expect(yield* client.reads).toEqual([]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "returns not found when the thumbnail object is gone",
    Effect.fn(function* () {
      const client = yield* makeThumbnailClient(
        Effect.fail(new S3Error({ cause: new MissingObjectCause({ message: "missing" }) })),
      );

      const file = yield* createImageWithThumbnail(`thumbnails/${createId()}.jpg`);
      const response = yield* client.get(signedPath(file.id));

      expect(response.status).toBe(404);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "surfaces storage failures as server errors instead of not found",
    Effect.fn(function* () {
      const client = yield* makeThumbnailClient(
        Effect.fail(
          new S3Error({
            cause: new GenericS3ErrorCause({
              message: "unavailable",
              method: "readFile",
              originalError: Option.none(),
            }),
          }),
        ),
      );

      const file = yield* createImageWithThumbnail(`thumbnails/${createId()}.jpg`);
      const response = yield* client.get(signedPath(file.id));

      expect(response.status).toBe(500);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "rate limits one file id past its per-minute budget",
    Effect.fn(function* () {
      const client = yield* makeThumbnailClient();
      const path = signedPath(createId());

      const statuses = yield* Effect.forEach(
        Array.range(1, 121),
        () => client.get(path).pipe(Effect.map((response) => response.status)),
        { concurrency: "unbounded" },
      );

      expect(Array.sort(statuses, Order.number)).toEqual([...Array.replicate(404, 120), 429]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "never spends a file's rate budget on invalid tokens",
    Effect.fn(function* () {
      const client = yield* makeThumbnailClient();
      const fileUploadId = createId();

      const statuses = yield* Effect.forEach(Array.range(1, 121), () =>
        client
          .get(`/asset/thumb/${fileUploadId}/not-a-token`)
          .pipe(Effect.map((response) => response.status)),
      );

      expect(Array.dedupe(statuses)).toEqual([404]);
    }, Effect.provide(createTestLayer())),
  );
});
