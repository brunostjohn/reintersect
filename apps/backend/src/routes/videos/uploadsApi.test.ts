import { RateLimiter } from "@effect/experimental";
import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  type AnalyticsService,
  type Mux,
  MuxError,
  MuxWebhookEventSchema,
} from "@reintersect/effect/services";
import { MuxTest, PosthogTest } from "@reintersect/effect/test";
import { MAX_VIDEO_UPLOAD_BYTES } from "@reintersect/effect/videos";
import { Context, Effect, Layer, Schema } from "effect";
import { vi } from "vitest";
import { createServerTestLayer } from "#__test__/index";
import { VideoUploadsApi } from "#api";
import { VideoUploadsApiLive } from "#routes/videos/index";
import { deliverMuxEvent } from "./webhookDelivery";

vi.mock("#middleware/index", async () => {
  const definition = await import("#middleware/paid/definition");
  const seedIds = await import("@reintersect/database/seedIds");
  const { Effect: TestEffect, Layer: TestLayer } = await import("effect");

  const paid = new definition.Paid({
    paid: true,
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
    CurrentPaid: definition.CurrentPaid,
    PaidMiddlewareLive: TestLayer.succeed(definition.PaidMiddleware, TestEffect.succeed(paid)),
  };
});

const FILE_NAME = "Quarterly planning walkthrough.mp4";
const FILE_SIZE = 48_000_000;
const COMPLETE_TIMEOUT_MS = 20_000;

const VideoUploadsTestApi = HttpApi.make("Api").add(VideoUploadsApi);

const makeClient = Effect.gen(function* () {
  const services = yield* Effect.context<AnalyticsService | Mux | PrismaService>();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    HttpLayerRouter.addHttpApi(VideoUploadsTestApi).pipe(
      Layer.provide(VideoUploadsApiLive),
      Layer.provide(
        Layer.mergeAll(
          Layer.succeedContext(
            services as Context.Context<Layer.Layer.Context<typeof VideoUploadsApiLive>>,
          ),
          RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
          HttpServer.layerContext,
        ),
      ),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return (path: string, body?: unknown) =>
    Effect.promise(async () => {
      const response = await handler(
        new Request(`http://localhost${path}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body ?? {}),
        }),
        Context.empty(),
      );

      const text = await response.text();

      return { status: response.status, body: text === "" ? null : JSON.parse(text) };
    });
});

const createUpload = (overrides: Record<string, unknown> = {}) => ({
  fileName: FILE_NAME,
  mimeType: "video/mp4",
  fileSize: FILE_SIZE,
  ...overrides,
});

const muxUnavailable = new MuxError({
  operation: "createDirectUpload",
  reason: "Upstream",
  retryable: true,
  message: "Mux createDirectUpload failed with status 503",
});

describe("POST /video/uploads", () => {
  it.scoped(
    "rejects a non-video mime type before touching Mux",
    Effect.fn(
      function* () {
        const post = yield* makeClient;
        const db = yield* PrismaService;
        const mux = yield* MuxTest;

        const response = yield* post("/video/uploads", createUpload({ mimeType: "image/png" }));
        const files = yield* db.fileUpload.findMany({ where: { bucket: "mux" } });
        const videos = yield* db.videoAsset.findMany({});

        expect(response).toEqual({
          status: 400,
          body: { _tag: "VideoUploadRejectedError", reason: "UnsupportedType" },
        });
        expect(files).toEqual([]);
        expect(videos).toEqual([]);
        expect(yield* mux.calls).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.scoped(
    "rejects a mime type that is not a single video subtype",
    Effect.fn(
      function* () {
        const post = yield* makeClient;
        const db = yield* PrismaService;
        const mux = yield* MuxTest;

        const response = yield* post("/video/uploads", createUpload({ mimeType: "video/../x" }));
        const files = yield* db.fileUpload.findMany({ where: { bucket: "mux" } });

        expect(response).toEqual({
          status: 400,
          body: { _tag: "VideoUploadRejectedError", reason: "UnsupportedType" },
        });
        expect(files).toEqual([]);
        expect(yield* mux.calls).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.scoped(
    "rejects a file larger than the upload cap",
    Effect.fn(
      function* () {
        const post = yield* makeClient;
        const db = yield* PrismaService;
        const mux = yield* MuxTest;

        const response = yield* post(
          "/video/uploads",
          createUpload({ fileSize: MAX_VIDEO_UPLOAD_BYTES + 1 }),
        );
        const files = yield* db.fileUpload.findMany({ where: { bucket: "mux" } });
        const videos = yield* db.videoAsset.findMany({});

        expect(response).toEqual({
          status: 400,
          body: { _tag: "VideoUploadRejectedError", reason: "TooLarge" },
        });
        expect(files).toEqual([]);
        expect(videos).toEqual([]);
        expect(yield* mux.calls).toEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.scoped(
    "creates the rows, the Mux upload and a nameless analytics event",
    Effect.fn(
      function* () {
        const post = yield* makeClient;
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        const response = yield* post("/video/uploads", createUpload());
        const { fileUploadId, uploadId, uploadUrl } = response.body;
        const file = yield* db.fileUpload.findUniqueOrThrow({ where: { id: fileUploadId } });
        const video = yield* db.videoAsset.findUniqueOrThrow({ where: { fileUploadId } });
        const captures = yield* posthog.getCapturedEvents;
        const created = captures.filter(({ event }) => event === "video_upload_created");

        expect(response.status).toBe(200);
        expect(uploadUrl).toBe(`https://storage.mux.test/uploads/${uploadId}`);
        expect(file).toMatchObject({
          bucket: "mux",
          objectUrl: uploadId,
          status: "Pending",
          fileSize: FILE_SIZE,
        });
        expect(video).toMatchObject({ status: "Uploading", muxUploadId: uploadId });
        expect(created).toHaveLength(1);
        expect(created[0]?.properties).toMatchObject({
          file_upload_id: fileUploadId,
          byte_size: FILE_SIZE,
          content_type: "video/mp4",
        });
        expect(JSON.stringify(created[0]?.properties)).not.toContain("Quarterly");
        expect(JSON.stringify(created[0]?.properties)).not.toContain(uploadUrl);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.scoped(
    "marks the upload failed and answers 503 when Mux is unavailable",
    Effect.fn(
      function* () {
        const post = yield* makeClient;
        const db = yield* PrismaService;
        const mux = yield* MuxTest;
        const posthog = yield* PosthogTest;

        yield* mux.failNext("createDirectUpload", muxUnavailable);

        const response = yield* post("/video/uploads", createUpload());
        const files = yield* db.fileUpload.findMany({ where: { bucket: "mux" } });
        const captures = yield* posthog.getCapturedEvents;

        expect(response.status).toBe(503);
        expect(files.map(({ status }) => status)).toEqual(["Failed"]);
        expect(captures.map(({ event }) => event)).not.toContain("video_upload_created");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );
});

describe("POST /video/uploads/:fileUploadId/complete", () => {
  it.scoped(
    "flips the upload to Uploaded once Mux created the asset",
    Effect.fn(
      function* () {
        const post = yield* makeClient;
        const db = yield* PrismaService;
        const mux = yield* MuxTest;

        const created = yield* post("/video/uploads", createUpload());
        const { fileUploadId, uploadId } = created.body;

        yield* mux.setUpload({
          id: uploadId,
          status: "asset_created",
          assetId: "asset-1",
          passthrough: fileUploadId,
        });

        const response = yield* post(`/video/uploads/${fileUploadId}/complete`);
        const file = yield* db.fileUpload.findUniqueOrThrow({ where: { id: fileUploadId } });
        const video = yield* db.videoAsset.findUniqueOrThrow({ where: { fileUploadId } });

        expect(response).toEqual({ status: 200, body: { fileUploadId, status: "Preparing" } });
        expect(file.status).toBe("Uploaded");
        expect(video.muxAssetId).toBe("asset-1");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.scoped(
    "answers 409 not received while Mux is still waiting for the bytes",
    Effect.fn(
      function* () {
        const post = yield* makeClient;
        const db = yield* PrismaService;
        const mux = yield* MuxTest;

        const created = yield* post("/video/uploads", createUpload());
        const { fileUploadId } = created.body;

        const response = yield* post(`/video/uploads/${fileUploadId}/complete`);
        const file = yield* db.fileUpload.findUniqueOrThrow({ where: { id: fileUploadId } });
        const polls = (yield* mux.calls).filter(
          ({ operation }) => operation === "retrieveDirectUpload",
        );

        expect(response.status).toBe(409);
        expect(response.body).toMatchObject({ _tag: "VideoUploadNotReceivedError", fileUploadId });
        expect(polls).toHaveLength(5);
        expect(file.status).toBe("Pending");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    COMPLETE_TIMEOUT_MS,
  );

  it.scoped(
    "marks the upload failed and answers 409 when Mux errored it",
    Effect.fn(
      function* () {
        const post = yield* makeClient;
        const db = yield* PrismaService;
        const mux = yield* MuxTest;

        const created = yield* post("/video/uploads", createUpload());
        const { fileUploadId, uploadId } = created.body;

        yield* mux.setUpload({
          id: uploadId,
          status: "errored",
          assetId: null,
          passthrough: fileUploadId,
        });

        const response = yield* post(`/video/uploads/${fileUploadId}/complete`);
        const file = yield* db.fileUpload.findUniqueOrThrow({ where: { id: fileUploadId } });
        const video = yield* db.videoAsset.findUniqueOrThrow({ where: { fileUploadId } });

        expect(response.status).toBe(409);
        expect(response.body).toMatchObject({
          _tag: "VideoUploadFailedError",
          fileUploadId,
          reason: "Errored",
        });
        expect(file.status).toBe("Failed");
        expect(video.status).toBe("Errored");
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.scoped(
    "reports the failure once when the errored webhook arrives after the completion",
    Effect.fn(
      function* () {
        const post = yield* makeClient;
        const mux = yield* MuxTest;
        const posthog = yield* PosthogTest;

        const created = yield* post("/video/uploads", createUpload());
        const { fileUploadId, uploadId } = created.body;

        yield* mux.setUpload({
          id: uploadId,
          status: "errored",
          assetId: null,
          passthrough: fileUploadId,
        });

        const response = yield* post(`/video/uploads/${fileUploadId}/complete`);

        yield* deliverMuxEvent(
          yield* Schema.decodeUnknown(MuxWebhookEventSchema)({
            id: createId(),
            created_at: "2026-09-25T10:00:00.000Z",
            type: "video.upload.errored",
            data: {
              id: uploadId,
              status: "errored",
              new_asset_settings: { passthrough: fileUploadId },
            },
          }),
        );

        const captures = yield* posthog.getCapturedEvents;
        const failed = captures.filter(({ event }) => event === "video_asset_failed");

        expect(response.status).toBe(409);
        expect(failed).toHaveLength(1);
        expect(failed[0]?.properties).toMatchObject({
          file_upload_id: fileUploadId,
          source: "direct_upload",
          stage: "upload",
          reason: "provider",
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.scoped(
    "answers 404 for an upload the caller does not own",
    Effect.fn(
      function* () {
        const post = yield* makeClient;

        const response = yield* post("/video/uploads/tz4a98xxat96iws9zmbrgj3a/complete");

        expect(response.status).toBe(404);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );
});
