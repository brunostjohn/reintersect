import type { VideoAssetStatus } from "#schema/video";
import { RateLimiter } from "@effect/experimental";
import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { AUSTIN_USER_ID, BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { AUSTIN_TEAM_ID, REINTERSECT_ORG_ID, SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { MUX_PLAYBACK_TOKEN_TTL, type Mux } from "@reintersect/effect/services";
import { MuxTest } from "@reintersect/effect/test";
import { Context, Duration, Effect, Layer } from "effect";
import { vi } from "vitest";
import { createFileUpload, createServerTestLayer } from "#__test__/index";
import { VideosApi } from "#api";
import { VideosApiLive } from "#routes/videos/index";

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

const PLAYBACK_ID = "playback-quarterly-walkthrough";
const DURATION_MS = 95_400;

const VideosTestApi = HttpApi.make("Api").add(VideosApi);

const RateLimiterTestLayer = RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory));

const testLayer = Layer.mergeAll(createServerTestLayer({ seed: true }), RateLimiterTestLayer);

const makeClient = Effect.gen(function* () {
  const services = yield* Effect.context<Mux | PrismaService | RateLimiter.RateLimiter>();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    HttpLayerRouter.addHttpApi(VideosTestApi).pipe(
      Layer.provide(VideosApiLive),
      Layer.provide(
        Layer.mergeAll(
          Layer.succeedContext(
            services as Context.Context<Layer.Layer.Context<typeof VideosApiLive>>,
          ),
          HttpServer.layerContext,
        ),
      ),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return (path: string) =>
    Effect.promise(async () => {
      const response = await handler(new Request(`http://localhost${path}`), Context.empty());

      const text = await response.text();

      return {
        status: response.status,
        cacheControl: response.headers.get("cache-control"),
        location: response.headers.get("location"),
        body: text === "" ? null : JSON.parse(text),
      };
    });
});

interface SeedVideoOptions {
  readonly status: VideoAssetStatus;
  readonly playbackId?: string;
  readonly memberId?: string;
  readonly orgId?: string;
  readonly postId?: string;
}

const seedVideo = Effect.fn("test.seedVideo")(function* ({
  status,
  playbackId,
  memberId = BRUNO_MEMBER_ID,
  orgId = REINTERSECT_ORG_ID,
  postId,
}: SeedVideoOptions) {
  const db = yield* PrismaService;

  const file = yield* createFileUpload({
    fileName: "Quarterly planning walkthrough.mp4",
    mimeType: "video/mp4",
    bucket: "mux",
    memberId,
    uploadLocation: postId === undefined ? null : "Post",
    locationId: postId ?? null,
  });

  yield* db.videoAsset.create({
    data: {
      fileUploadId: file.id,
      orgId,
      status,
      playbackId: playbackId ?? null,
      durationMs: status === "Ready" ? DURATION_MS : null,
      aspectRatio: status === "Ready" ? "16:9" : null,
      transcriptStatus: status === "Ready" ? "Ready" : "Pending",
    },
  });

  return file.id;
});

describe("GET /video/:fileUploadId/playback", () => {
  it.scoped(
    "signs the three playback tokens for a ready video",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const fileUploadId = yield* seedVideo({ status: "Ready", playbackId: PLAYBACK_ID });
      const before = Date.now();

      const response = yield* get(`/video/${fileUploadId}/playback`);

      expect(response.status).toBe(200);
      expect(response.cacheControl).toBe("private, no-store");
      expect(response.body).toMatchObject({
        status: "Ready",
        playbackId: PLAYBACK_ID,
        tokens: {
          playback: `token:video:${PLAYBACK_ID}`,
          thumbnail: `token:thumbnail:${PLAYBACK_ID}`,
          storyboard: `token:storyboard:${PLAYBACK_ID}`,
        },
        durationMs: DURATION_MS,
        aspectRatio: "16:9",
      });
      expect(response.body.expiresAt).toBeGreaterThanOrEqual(
        before + Duration.toMillis(MUX_PLAYBACK_TOKEN_TTL),
      );
    }, Effect.provide(testLayer)),
  );

  it.scoped(
    "answers null tokens without signing while the video is preparing",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const mux = yield* MuxTest;
      const fileUploadId = yield* seedVideo({ status: "Preparing" });

      const response = yield* get(`/video/${fileUploadId}/playback`);

      expect(response).toMatchObject({
        status: 200,
        body: {
          status: "Preparing",
          playbackId: null,
          tokens: null,
          expiresAt: null,
          durationMs: null,
          aspectRatio: null,
        },
      });
      expect(yield* mux.calls).toEqual([]);
    }, Effect.provide(testLayer)),
  );

  it.scoped(
    "answers 404 for a video uploaded by a member of another workspace",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const db = yield* PrismaService;
      const mux = yield* MuxTest;

      const sandboxMember = yield* db.member.findFirstOrThrow({
        where: { organizationId: SANDBOX_ORG_ID, userId: AUSTIN_USER_ID },
      });
      const fileUploadId = yield* seedVideo({
        status: "Ready",
        playbackId: PLAYBACK_ID,
        memberId: sandboxMember.id,
        orgId: SANDBOX_ORG_ID,
      });

      const response = yield* get(`/video/${fileUploadId}/playback`);

      expect(response.status).toBe(404);
      expect(yield* mux.calls).toEqual([]);
    }, Effect.provide(testLayer)),
  );

  it.scoped(
    "answers 403 for a video posted in a circle the caller is not in",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const db = yield* PrismaService;

      const post = yield* db.teamMessageBoardPost.findFirstOrThrow({
        where: { teamId: AUSTIN_TEAM_ID },
      });
      const fileUploadId = yield* seedVideo({
        status: "Ready",
        playbackId: PLAYBACK_ID,
        memberId: post.authorId,
        postId: post.id,
      });

      const response = yield* get(`/video/${fileUploadId}/playback`);

      expect(response.status).toBe(403);
    }, Effect.provide(testLayer)),
  );

  it.scopedLive(
    "stops answering once the member spent the hourly playback budget",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const ratelimiter = yield* RateLimiter.RateLimiter;
      const fileUploadId = yield* seedVideo({ status: "Ready", playbackId: PLAYBACK_ID });

      yield* ratelimiter.consume({
        key: `video::playback::${BRUNO_MEMBER_ID}`,
        limit: 600,
        window: Duration.hours(1),
        tokens: 599,
        onExceeded: "fail",
      });

      const last = yield* get(`/video/${fileUploadId}/playback`);
      const limited = yield* get(`/video/${fileUploadId}/playback`);

      expect(last.status).toBe(200);
      expect(limited.status).toBe(429);
      expect(limited.body).toMatchObject({ _tag: "RateLimitError" });
    }, Effect.provide(testLayer)),
  );
});

describe("GET /video/:fileUploadId/transcript", () => {
  it.scoped(
    "answers the cues ordered by sequence",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const db = yield* PrismaService;
      const fileUploadId = yield* seedVideo({ status: "Ready", playbackId: PLAYBACK_ID });

      yield* db.videoAssetTranscriptCue.createMany({
        data: [
          { fileUploadId, seq: 2, startMs: 4000, endMs: 6500, text: "Then the roadmap." },
          { fileUploadId, seq: 0, startMs: 0, endMs: 1800, text: "Hi everyone." },
          { fileUploadId, seq: 1, startMs: 1800, endMs: 4000, text: "First the numbers." },
        ],
      });

      const response = yield* get(`/video/${fileUploadId}/transcript`);

      expect(response).toEqual({
        status: 200,
        cacheControl: "private, max-age=60",
        location: null,
        body: {
          transcriptStatus: "Ready",
          cues: [
            { seq: 0, startMs: 0, endMs: 1800, text: "Hi everyone." },
            { seq: 1, startMs: 1800, endMs: 4000, text: "First the numbers." },
            { seq: 2, startMs: 4000, endMs: 6500, text: "Then the roadmap." },
          ],
        },
      });
    }, Effect.provide(testLayer)),
  );
});

describe("GET /video/:fileUploadId/thumbnail", () => {
  const signedUrl = `https://image.mux.com/${PLAYBACK_ID}/thumbnail.jpg?token=token:thumbnail:${PLAYBACK_ID}`;

  it.scoped(
    "redirects to a signed thumbnail at the clamped, floored time",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const mux = yield* MuxTest;
      const fileUploadId = yield* seedVideo({ status: "Ready", playbackId: PLAYBACK_ID });

      const early = yield* get(`/video/${fileUploadId}/thumbnail?time=12.7&width=320`);
      const late = yield* get(`/video/${fileUploadId}/thumbnail?time=5000`);
      const negative = yield* get(`/video/${fileUploadId}/thumbnail?time=-3`);

      expect(early).toMatchObject({
        status: 302,
        location: signedUrl,
        cacheControl: "private, max-age=3600",
      });
      expect(late.status).toBe(302);
      expect(negative.status).toBe(302);
      expect(yield* mux.calls).toEqual([
        {
          operation: "signedThumbnailUrl",
          args: { playbackId: PLAYBACK_ID, timeSeconds: 12, width: 320 },
        },
        {
          operation: "signedThumbnailUrl",
          args: { playbackId: PLAYBACK_ID, timeSeconds: 95, width: 640 },
        },
        {
          operation: "signedThumbnailUrl",
          args: { playbackId: PLAYBACK_ID, timeSeconds: 0, width: 640 },
        },
      ]);
    }, Effect.provide(testLayer)),
  );

  it.scoped(
    "answers the signed url as JSON when redirect is false",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const fileUploadId = yield* seedVideo({ status: "Ready", playbackId: PLAYBACK_ID });

      const response = yield* get(`/video/${fileUploadId}/thumbnail?redirect=false`);

      expect(response).toEqual({
        status: 200,
        cacheControl: "private, no-store",
        location: null,
        body: { url: signedUrl },
      });
    }, Effect.provide(testLayer)),
  );

  it.scoped(
    "answers 404 until the video is ready",
    Effect.fn(function* () {
      const get = yield* makeClient;
      const mux = yield* MuxTest;
      const fileUploadId = yield* seedVideo({ status: "Preparing" });

      const response = yield* get(`/video/${fileUploadId}/thumbnail`);

      expect(response.status).toBe(404);
      expect(yield* mux.calls).toEqual([]);
    }, Effect.provide(testLayer)),
  );
});
