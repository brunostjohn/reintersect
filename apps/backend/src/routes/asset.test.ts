import { RateLimiter } from "@effect/experimental";
import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BRUNO_TEAM_ID, FABIA_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { LADDER_REVISION } from "@reintersect/effect/imageVariants";
import { S3Service } from "@reintersect/effect/services";
import { Array, Context, Effect, Layer, Ref } from "effect";
import { vi } from "vitest";
import { createFileUpload, createServerTestLayer } from "#__test__/index";
import { AssetApi } from "#api";
import { AssetApiLive } from "#routes/asset";

vi.mock("#middleware/index", async () => {
  const definition = await import("#middleware/org/definition");
  const seedIds = await import("@reintersect/database/seedIds");
  const { Effect: TestEffect, Layer: TestLayer } = await import("effect");

  const orgAndMember = new definition.OrgAndMember({
    org: { id: seedIds.REINTERSECT_ORG_ID, name: "Reintersect" },
    member: {
      id: seedIds.BRUNO_MEMBER_ID,
      role: "owner",
      userId: seedIds.BRUNO_USER_ID,
      organizationId: seedIds.REINTERSECT_ORG_ID,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    },
    session: { userId: seedIds.BRUNO_USER_ID, activeOrganizationId: seedIds.REINTERSECT_ORG_ID },
    user: { id: seedIds.BRUNO_USER_ID, email: "bruno@example.com" },
  });

  return {
    CurrentOrgAndMember: definition.CurrentOrgAndMember,
    OrgMiddlewareLive: TestLayer.succeed(
      definition.OrgMiddleware,
      TestEffect.succeed(orgAndMember),
    ),
  };
});

const AGENT_BUCKET = "reintersect-agent-uploads-test";

const AssetTestApi = HttpApi.make("Api").add(AssetApi);

interface PresignCall {
  readonly method: "getFile" | "getAgentAttachment";
  readonly key: string;
  readonly cdn?: string;
  readonly fileName?: string;
  readonly disposition?: string;
  readonly responseContentType?: string;
}

const createTestLayer = () =>
  Layer.mergeAll(
    createServerTestLayer({ seed: true }),
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
  );

const makeAssetClient = Effect.gen(function* () {
  const s3 = yield* S3Service;
  const calls = yield* Ref.make<ReadonlyArray<PresignCall>>(Array.empty());
  const services = yield* Effect.context<PrismaService | RateLimiter.RateLimiter>();

  const context = Context.add(services, S3Service, {
    ...s3,
    agentAttachmentsBucket: AGENT_BUCKET,
    getFile: ({ key, cdn, fileName, disposition, responseContentType }) =>
      Ref.update(
        calls,
        Array.append<PresignCall>({
          method: "getFile",
          key: key ?? "",
          cdn,
          fileName,
          disposition,
          responseContentType,
        }),
      ).pipe(Effect.as(`https://storage.test/${cdn}/${key}`)),
    getAgentAttachment: (key, options) =>
      Ref.update(
        calls,
        Array.append<PresignCall>({
          method: "getAgentAttachment",
          key,
          fileName: options?.fileName,
          disposition: options?.disposition,
          responseContentType: options?.responseContentType,
        }),
      ).pipe(Effect.as(`https://storage.test/agent/${key}`)),
  });
  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    HttpLayerRouter.addHttpApi(AssetTestApi).pipe(
      Layer.provide(AssetApiLive),
      Layer.provide(
        Layer.mergeAll(
          Layer.succeedContext(
            context as Context.Context<Layer.Layer.Context<typeof AssetApiLive>>,
          ),
          HttpServer.layerContext,
        ),
      ),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return {
    calls: Ref.get(calls),
    get: (path: string) =>
      Effect.promise(() =>
        handler(new Request(`http://localhost${path}`, { redirect: "manual" }), Context.empty()),
      ),
  };
});

const createImage = (overrides: Parameters<typeof createFileUpload>[0] = {}) =>
  createFileUpload({ fileName: "photo.png", mimeType: "image/png", ...overrides });

describe("asset image route", () => {
  it.scoped(
    "presigns the clamped variant for a completed row",
    Effect.fn(function* () {
      const client = yield* makeAssetClient;

      const file = yield* createImage({
        width: 2000,
        transformStatus: "Completed",
        transformRevision: LADDER_REVISION,
      });
      const response = yield* client.get(`/asset/image/${file.id}/photo.png?w=640&f=webp`);
      const variantKey = `${REINTERSECT_ORG_ID}/variants/${file.id}/w320.webp`;

      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe(`https://storage.test/aphrodite/${variantKey}`);
      expect(response.headers.get("cache-control")).toMatch(/^private, max-age=\d+$/);
      expect(yield* client.calls).toEqual([
        { method: "getFile", key: variantKey, cdn: "aphrodite", fileName: undefined },
      ]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "serves the pending original uncached while the transform runs",
    Effect.fn(function* () {
      const client = yield* makeAssetClient;

      const file = yield* createImage({ transformStatus: "Pending" });
      const json = yield* client.get(`/asset/image/${file.id}?w=768&f=avif&redirect=false`);
      const body = yield* Effect.promise(() => json.json());
      const redirect = yield* client.get(`/asset/image/${file.id}?w=768&f=avif`);

      expect(json.status).toBe(200);
      expect(json.headers.get("cache-control")).toBe("no-store");
      expect(body).toEqual({
        url: `https://storage.test/aphrodite/${file.objectUrl}`,
        pending: true,
      });
      expect(redirect.status).toBe(302);
      expect(redirect.headers.get("cache-control")).toBe("private, no-store");
      expect(yield* client.calls).toEqual(
        Array.replicate(
          { method: "getFile", key: file.objectUrl, cdn: "aphrodite", fileName: "photo.png" },
          2,
        ),
      );
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "presigns agent-bucket originals against the agent bucket",
    Effect.fn(function* () {
      const client = yield* makeAssetClient;

      const file = yield* createImage({ bucket: AGENT_BUCKET });
      const response = yield* client.get(`/asset/image/${file.id}?redirect=false`);
      const body = yield* Effect.promise(() => response.json());

      expect(body).toEqual({
        url: `https://storage.test/agent/${file.objectUrl}`,
        pending: false,
      });
      expect(yield* client.calls).toEqual([
        { method: "getAgentAttachment", key: file.objectUrl, fileName: "photo.png" },
      ]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "treats an invalid selector as a missing asset",
    Effect.fn(function* () {
      const client = yield* makeAssetClient;

      const file = yield* createImage({
        width: 2000,
        transformStatus: "Completed",
        transformRevision: LADDER_REVISION,
      });
      const partial = yield* client.get(`/asset/image/${file.id}?w=640`);
      const negative = yield* client.get(`/asset/image/${file.id}?w=-1&f=webp`);

      expect(partial.status).toBe(404);
      expect(negative.status).toBe(404);
      expect(yield* client.calls).toEqual([]);
    }, Effect.provide(createTestLayer())),
  );
});

describe("asset image route for rendered PDFs", () => {
  it.scoped(
    "presigns the rendered rung of a completed PDF",
    Effect.fn(function* () {
      const client = yield* makeAssetClient;

      const file = yield* createFileUpload({
        width: 1240,
        transformStatus: "Completed",
        transformRevision: LADDER_REVISION,
      });
      const response = yield* client.get(`/asset/image/${file.id}/test.pdf?w=320&f=webp`);
      const variantKey = `${REINTERSECT_ORG_ID}/variants/${file.id}/w320.webp`;

      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe(`https://storage.test/aphrodite/${variantKey}`);
      expect(yield* client.calls).toEqual([
        { method: "getFile", key: variantKey, cdn: "aphrodite", fileName: undefined },
      ]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "never serves the PDF original from the image route",
    Effect.fn(function* () {
      const client = yield* makeAssetClient;

      const completed = yield* createFileUpload({
        width: 1240,
        transformStatus: "Completed",
        transformRevision: LADDER_REVISION,
      });
      const pending = yield* createFileUpload({ transformStatus: "Pending" });
      const bare = yield* client.get(`/asset/image/${completed.id}/test.pdf`);
      const rendering = yield* client.get(`/asset/image/${pending.id}/test.pdf?w=320&f=webp`);

      expect(bare.status).toBe(404);
      expect(rendering.status).toBe(404);
      expect(rendering.headers.get("cache-control")).toBe("no-store");
      expect(yield* client.calls).toEqual([]);
    }, Effect.provide(createTestLayer())),
  );
});

describe("asset file route", () => {
  it.scoped(
    "redirects to an inline presigned original",
    Effect.fn(function* () {
      const client = yield* makeAssetClient;

      const file = yield* createFileUpload();
      const response = yield* client.get(`/asset/file/${file.id}/ignored-name.pdf`);

      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe(
        `https://storage.test/aphrodite/${file.objectUrl}`,
      );
      expect(response.headers.get("cache-control")).toMatch(/^private, max-age=\d+$/);
      expect(yield* client.calls).toEqual([
        {
          method: "getFile",
          key: file.objectUrl,
          cdn: "aphrodite",
          fileName: "test.pdf",
          disposition: "inline",
          responseContentType: undefined,
        },
      ]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "serves active content as plain text",
    Effect.fn(function* () {
      const client = yield* makeAssetClient;

      const file = yield* createFileUpload({ fileName: "page.html", mimeType: "text/html" });
      const response = yield* client.get(`/asset/file/${file.id}/page.html`);

      expect(response.status).toBe(302);
      expect(yield* client.calls).toEqual([
        {
          method: "getFile",
          key: file.objectUrl,
          cdn: "aphrodite",
          fileName: "page.html",
          disposition: "inline",
          responseContentType: "text/plain; charset=utf-8",
        },
      ]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "answers the presigned URL as uncached JSON on request",
    Effect.fn(function* () {
      const client = yield* makeAssetClient;

      const file = yield* createFileUpload();
      const response = yield* client.get(`/asset/file/${file.id}/test.pdf?redirect=false`);
      const body = yield* Effect.promise(() => response.json());

      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(body).toEqual({
        url: `https://storage.test/aphrodite/${file.objectUrl}`,
        pending: false,
      });
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "presigns agent-bucket uploads against the agent bucket",
    Effect.fn(function* () {
      const client = yield* makeAssetClient;

      const file = yield* createFileUpload({ bucket: AGENT_BUCKET });
      const response = yield* client.get(`/asset/file/${file.id}/test.pdf`);

      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe(`https://storage.test/agent/${file.objectUrl}`);
      expect(yield* client.calls).toEqual([
        {
          method: "getAgentAttachment",
          key: file.objectUrl,
          fileName: "test.pdf",
          disposition: "inline",
          responseContentType: undefined,
        },
      ]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "hides an upload the member cannot reach",
    Effect.fn(function* () {
      const client = yield* makeAssetClient;

      const file = yield* createFileUpload({
        memberId: FABIA_MEMBER_ID,
        uploadLocation: null,
        locationId: createId(),
      });
      const response = yield* client.get(`/asset/file/${file.id}/test.pdf`);

      expect(response.status).toBe(404);
      expect(yield* client.calls).toEqual([]);
    }, Effect.provide(createTestLayer())),
  );
});

describe("asset image route for videos", () => {
  const createVideo = (overrides: Parameters<typeof createFileUpload>[0] = {}) =>
    createFileUpload({ fileName: "clip.mp4", mimeType: "video/mp4", ...overrides });

  it.scoped(
    "presigns the poster rung for a completed ladder",
    Effect.fn(function* () {
      const client = yield* makeAssetClient;

      const file = yield* createVideo({
        width: 1920,
        transformStatus: "Completed",
        transformRevision: LADDER_REVISION,
      });
      const response = yield* client.get(`/asset/image/${file.id}/clip.mp4?w=640&f=webp`);
      const variantKey = `${REINTERSECT_ORG_ID}/variants/${file.id}/w320.webp`;

      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe(`https://storage.test/aphrodite/${variantKey}`);
      expect(yield* client.calls).toEqual([
        { method: "getFile", key: variantKey, cdn: "aphrodite", fileName: undefined },
      ]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "returns not found without a selector or before the ladder exists",
    Effect.fn(function* () {
      const client = yield* makeAssetClient;

      const completed = yield* createVideo({
        width: 1920,
        transformStatus: "Completed",
        transformRevision: LADDER_REVISION,
      });
      const pending = yield* createVideo({ transformStatus: "Pending" });
      const unselected = yield* client.get(`/asset/image/${completed.id}/clip.mp4`);
      const unselectedJson = yield* client.get(`/asset/image/${completed.id}?redirect=false`);
      const pendingPoster = yield* client.get(`/asset/image/${pending.id}?w=640&f=webp`);

      expect(unselected.status).toBe(404);
      expect(unselectedJson.status).toBe(404);
      expect(pendingPoster.status).toBe(404);
      expect(yield* client.calls).toEqual([]);
    }, Effect.provide(createTestLayer())),
  );
});

describe("asset banner route", () => {
  it.scoped(
    "presigns the banner rung once the team is stamped",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeAssetClient;
      const imageKey = `banners/${createId()}.png`;

      yield* db.team.update({
        where: { id: BRUNO_TEAM_ID },
        data: { image: imageKey, imageTransformedAt: new Date() },
      });
      const response = yield* client.get(`/asset/banner/${imageKey}?w=1600&f=webp`);

      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe(
        `https://storage.test/aphrodite/${imageKey}__v/w1024.webp`,
      );
      expect(yield* client.calls).toEqual([
        {
          method: "getFile",
          key: `${imageKey}__v/w1024.webp`,
          cdn: "aphrodite",
          fileName: undefined,
        },
      ]);
    }, Effect.provide(createTestLayer())),
  );
});
