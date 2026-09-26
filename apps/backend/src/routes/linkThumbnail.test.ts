import { RateLimiter } from "@effect/experimental";
import { HttpLayerRouter } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { MissingObjectCause, S3Error } from "@reintersect/effect/errors";
import { S3Service } from "@reintersect/effect/services";
import { linkThumbnailPath, linkThumbnailToken } from "@reintersect/effect/utils";
import { Array, ConfigProvider, Context, Effect, Layer, Order, Redacted, Ref } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { LinkThumbnailRoute } from "#routes/linkThumbnail";

const SIGNING_SECRET = "link-thumbnail-test-secret";
const THUMBNAIL_BYTES = new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 0x57, 0x45, 0x42, 0x50]);

const createTestLayer = () =>
  Layer.mergeAll(
    createServerTestLayer({ seed: true }),
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
  );

const signedPath = (webPageId: string) =>
  linkThumbnailPath(
    webPageId,
    linkThumbnailToken({ secret: Redacted.make(SIGNING_SECRET), webPageId }),
  );

const createWebPage = Effect.fn("test.createWebPage")(function* (imageTransformedAt: Date | null) {
  const db = yield* PrismaService;
  const url = `https://example.com/${createId()}`;

  const webPage = yield* db.webPage.create({
    data: {
      normalizedUrl: url,
      url,
      imageKey: `web/pages/${createId()}/0123456789abcdef`,
      imageWidth: 1200,
      imageHeight: 630,
      imageTransformedAt,
    },
  });

  return { id: webPage.id, imageKey: webPage.imageKey ?? "" };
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
      HttpLayerRouter.addAll([LinkThumbnailRoute]),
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

describe("link thumbnail route", () => {
  it.scoped(
    "serves the 320 webp rung of a stamped page image",
    Effect.fn(function* () {
      const client = yield* makeThumbnailClient();

      const page = yield* createWebPage(new Date());
      const response = yield* client.get(signedPath(page.id));
      const body = yield* Effect.promise(() => response.arrayBuffer());

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/webp");
      expect(response.headers.get("cache-control")).toBe("public, max-age=604800");
      expect(response.headers.get("content-length")).toBe(String(THUMBNAIL_BYTES.byteLength));
      expect(new Uint8Array(body)).toEqual(THUMBNAIL_BYTES);
      expect(yield* client.reads).toEqual([`${page.imageKey}__v/w320.webp`]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "serves the original uncached while the ladder is pending",
    Effect.fn(function* () {
      const client = yield* makeThumbnailClient();

      const page = yield* createWebPage(null);
      const response = yield* client.get(signedPath(page.id));

      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(yield* client.reads).toEqual([page.imageKey]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "refuses a token signed for another page",
    Effect.fn(function* () {
      const client = yield* makeThumbnailClient();

      const page = yield* createWebPage(new Date());
      const other = yield* createWebPage(new Date());
      const [, , , , token = ""] = signedPath(other.id).split("/");
      const response = yield* client.get(`/link/thumb/${page.id}/${token}`);

      expect(response.status).toBe(404);
      expect(yield* client.reads).toEqual([]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "returns not found for a page without an image or a missing object",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeThumbnailClient(
        Effect.fail(new S3Error({ cause: new MissingObjectCause({ message: "missing" }) })),
      );
      const url = `https://example.com/${createId()}`;

      const imageless = yield* db.webPage.create({ data: { normalizedUrl: url, url } });
      const page = yield* createWebPage(new Date());
      const missingImage = yield* client.get(signedPath(imageless.id));
      const missingObject = yield* client.get(signedPath(page.id));

      expect(missingImage.status).toBe(404);
      expect(missingObject.status).toBe(404);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "rate limits one page id past its per-minute budget",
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
});
