import type { FileUpload } from "@reintersect/database";
import type { MuxAsset } from "@reintersect/effect/services";
import type { VideoAssetStatus } from "#schema/video";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { RedisError, RedisSetCause } from "@reintersect/effect/errors";
import { MuxError, MuxWebhookEventSchema, RedisClientService } from "@reintersect/effect/services";
import { MuxTest, PosthogTest } from "@reintersect/effect/test";
import { Effect, Layer, Schema } from "effect";
import { createFileUpload, createServerTestLayer } from "#__test__/index";
import { deliverMuxEvent } from "./webhookDelivery";

const PLAYBACK_ID = "playback-quarterly-walkthrough";

const testLayer = createServerTestLayer({ seed: true });

const muxEvent = (event: {
  readonly type: string;
  readonly data?: unknown;
  readonly id?: string;
}) =>
  Schema.decodeUnknownSync(MuxWebhookEventSchema)({
    id: createId(),
    created_at: "2026-09-25T10:00:00.000Z",
    ...event,
  });

interface SeedVideoOptions {
  readonly fileStatus: FileUpload["status"];
  readonly status: VideoAssetStatus;
  readonly muxAssetId?: string;
  readonly muxUploadId?: string;
  readonly staticRenditionStatus?: "Pending" | "Skipped";
}

const seedVideo = Effect.fn("test.seedVideo")(function* ({
  fileStatus,
  status,
  muxAssetId,
  muxUploadId,
  staticRenditionStatus,
}: SeedVideoOptions) {
  const db = yield* PrismaService;

  const file = yield* createFileUpload({
    fileName: "Quarterly planning walkthrough.mp4",
    mimeType: "video/mp4",
    bucket: "mux",
    objectUrl: muxUploadId ?? "pending",
    status: fileStatus,
  });

  yield* db.videoAsset.create({
    data: {
      fileUploadId: file.id,
      orgId: REINTERSECT_ORG_ID,
      status,
      muxAssetId: muxAssetId ?? null,
      muxUploadId: muxUploadId ?? null,
      staticRenditionStatus,
    },
  });

  return file.id;
});

const readyAsset = (muxAssetId: string, fileUploadId: string) => ({
  id: muxAssetId,
  status: "ready",
  passthrough: fileUploadId,
  playback_ids: [{ id: PLAYBACK_ID, policy: "signed" }],
  duration: 95.4,
  aspect_ratio: "16:9",
  resolution_tier: "1080p",
  tracks: [{ id: "video-track", type: "video", status: "ready" }],
});

const capturedEvents = (name: string) =>
  PosthogTest.pipe(
    Effect.flatMap(({ getCapturedEvents }) => getCapturedEvents),
    Effect.map((events) => events.filter(({ event }) => event === name)),
  );

const RedisDownLayer = Layer.effect(
  RedisClientService,
  Effect.map(RedisClientService, (redis) =>
    RedisClientService.make({
      ...redis,
      setIfAbsent: () =>
        Effect.fail(new RedisError({ cause: new RedisSetCause({ message: "Redis is down" }) })),
    }),
  ),
);

describe("deliverMuxEvent", () => {
  it.effect(
    "acknowledges a duplicate event id without applying it",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const redis = yield* RedisClientService;

      const muxUploadId = createId();
      const fileUploadId = yield* seedVideo({
        fileStatus: "Pending",
        status: "Uploading",
        muxUploadId,
      });
      const event = muxEvent({
        type: "video.upload.asset_created",
        data: { id: muxUploadId, status: "asset_created", asset_id: createId() },
      });

      yield* redis.set(`mux:webhook:${event.id}`, "1");

      expect(yield* deliverMuxEvent(event)).toEqual({ status: "ok" });
      expect(yield* db.videoAsset.findUniqueOrThrow({ where: { fileUploadId } })).toMatchObject({
        status: "Uploading",
        muxAssetId: null,
      });
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "still applies the event when Redis cannot deduplicate it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const muxUploadId = createId();
        const muxAssetId = createId();
        const fileUploadId = yield* seedVideo({
          fileStatus: "Pending",
          status: "Uploading",
          muxUploadId,
        });

        yield* deliverMuxEvent(
          muxEvent({
            type: "video.upload.asset_created",
            data: { id: muxUploadId, status: "asset_created", asset_id: muxAssetId },
          }),
        );

        expect(yield* db.videoAsset.findUniqueOrThrow({ where: { fileUploadId } })).toMatchObject({
          status: "Preparing",
          muxAssetId,
        });
        expect(
          yield* db.fileUpload.findUniqueOrThrow({ where: { id: fileUploadId } }),
        ).toMatchObject({ status: "Uploaded" });
      },
      Effect.provide(RedisDownLayer.pipe(Layer.provideMerge(testLayer))),
    ),
  );

  it.effect(
    "releases the dedupe key and answers 503 when applying the event fails",
    Effect.fn(function* () {
      const mux = yield* MuxTest;
      const redis = yield* RedisClientService;

      const event = muxEvent({
        type: "video.asset.track.ready",
        data: { id: "track-1", asset_id: createId(), type: "text", status: "ready" },
      });

      yield* mux.failNext(
        "retrieveAsset",
        new MuxError({
          operation: "retrieveAsset",
          reason: "Upstream",
          retryable: false,
          message: "Mux retrieveAsset failed with status 500",
        }),
      );

      const error = yield* deliverMuxEvent(event).pipe(Effect.flip);

      expect(error).toMatchObject({ _tag: "ServiceUnavailable" });
      expect(yield* redis.has(`mux:webhook:${event.id}`)).toBe(false);
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "acknowledges another stack's event and an unknown type without writing anything",
    Effect.fn(function* () {
      const jobs = yield* BackgroundJobsTest;

      const unrelated = yield* deliverMuxEvent(
        muxEvent({ type: "video.asset.ready", data: readyAsset(createId(), createId()) }),
      );
      const unknown = yield* deliverMuxEvent(
        muxEvent({ type: "video.live_stream.created", data: { id: createId() } }),
      );

      expect([unrelated, unknown]).toEqual([{ status: "ok" }, { status: "ok" }]);
      expect(yield* jobs.getScheduledJobs).toEqual([]);
      expect(yield* capturedEvents("video_asset_ready")).toEqual([]);
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "flips a ready asset once and schedules its poster ladder and search sync",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const muxAssetId = createId();
      const fileUploadId = yield* seedVideo({
        fileStatus: "Uploaded",
        status: "Preparing",
        muxAssetId,
      });
      const data = readyAsset(muxAssetId, fileUploadId);

      yield* deliverMuxEvent(muxEvent({ type: "video.asset.ready", data }));
      yield* deliverMuxEvent(muxEvent({ type: "video.asset.ready", data }));

      const scheduled = yield* jobs.getScheduledJobs;
      const ready = yield* capturedEvents("video_asset_ready");

      expect(yield* db.videoAsset.findUniqueOrThrow({ where: { fileUploadId } })).toMatchObject({
        status: "Ready",
        playbackId: PLAYBACK_ID,
        durationMs: 95_400,
      });
      expect(yield* db.fileUpload.findUniqueOrThrow({ where: { id: fileUploadId } })).toMatchObject(
        { transformStatus: "Pending" },
      );
      expect(scheduled.map(({ jobId, payload }) => ({ jobId, payload }))).toEqual([
        { jobId: "transform-image", payload: { target: { _tag: "file", fileUploadId } } },
        { jobId: "sync-asset-to-meilisearch", payload: { fileUploadId } },
      ]);
      expect(ready).toHaveLength(1);
      expect(ready[0]?.properties).toMatchObject({
        file_upload_id: fileUploadId,
        source: "direct_upload",
        duration_seconds: 95,
      });
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "schedules the transcript fetch for a ready generated track",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const muxAssetId = createId();
      const fileUploadId = yield* seedVideo({
        fileStatus: "Uploaded",
        status: "Ready",
        muxAssetId,
      });

      yield* deliverMuxEvent(
        muxEvent({
          type: "video.asset.track.ready",
          data: {
            id: "track-1",
            asset_id: muxAssetId,
            type: "text",
            text_source: "generated_vod",
            status: "ready",
            language_code: "en",
          },
        }),
      );

      const scheduled = yield* jobs.getScheduledJobs;

      expect(yield* db.videoAsset.findUniqueOrThrow({ where: { fileUploadId } })).toMatchObject({
        transcriptTrackId: "track-1",
        transcriptStatus: "Pending",
      });
      expect(scheduled).toHaveLength(1);
      expect(scheduled[0]).toMatchObject({
        jobId: "fetch-video-transcript",
        payload: { fileUploadId, trackId: "track-1" },
        options: { deduplication: { id: `video-transcript:${fileUploadId}:track-1` } },
      });
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "fails the transcript and reports it once across an errored track redelivery",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const jobs = yield* BackgroundJobsTest;

      const muxAssetId = createId();
      const fileUploadId = yield* seedVideo({
        fileStatus: "Uploaded",
        status: "Ready",
        muxAssetId,
      });
      const data = {
        id: "track-1",
        asset_id: muxAssetId,
        type: "text",
        text_source: "generated_vod",
        status: "errored",
        language_code: "en",
      };

      yield* deliverMuxEvent(muxEvent({ type: "video.asset.track.errored", data }));
      yield* deliverMuxEvent(muxEvent({ type: "video.asset.track.errored", data }));

      const failed = yield* capturedEvents("video_transcript_failed");

      expect(yield* db.videoAsset.findUniqueOrThrow({ where: { fileUploadId } })).toMatchObject({
        transcriptStatus: "Failed",
      });
      expect(yield* jobs.getScheduledJobs).toEqual([]);
      expect(failed).toHaveLength(1);
      expect(failed[0]?.properties).toMatchObject({
        file_upload_id: fileUploadId,
        category: "mux",
      });
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "fails an errored direct upload and reports it",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const muxUploadId = createId();
      const fileUploadId = yield* seedVideo({
        fileStatus: "Pending",
        status: "Uploading",
        muxUploadId,
      });

      yield* deliverMuxEvent(
        muxEvent({
          type: "video.upload.errored",
          data: {
            id: muxUploadId,
            status: "errored",
            new_asset_settings: { passthrough: fileUploadId },
          },
        }),
      );

      const failed = yield* capturedEvents("video_asset_failed");

      expect(yield* db.videoAsset.findUniqueOrThrow({ where: { fileUploadId } })).toMatchObject({
        status: "Errored",
      });
      expect(yield* db.fileUpload.findUniqueOrThrow({ where: { id: fileUploadId } })).toMatchObject(
        { status: "Failed" },
      );
      expect(failed).toHaveLength(1);
      expect(failed[0]?.properties).toMatchObject({
        file_upload_id: fileUploadId,
        source: "direct_upload",
        stage: "upload",
        reason: "provider",
      });
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "settles asset.ready that arrives before upload.asset_created",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const muxUploadId = createId();
      const muxAssetId = createId();
      const fileUploadId = yield* seedVideo({
        fileStatus: "Pending",
        status: "Uploading",
        muxUploadId,
      });

      yield* deliverMuxEvent(
        muxEvent({
          type: "video.asset.ready",
          data: { ...readyAsset(muxAssetId, fileUploadId), upload_id: muxUploadId },
        }),
      );
      yield* deliverMuxEvent(
        muxEvent({
          type: "video.upload.asset_created",
          data: { id: muxUploadId, status: "asset_created", asset_id: muxAssetId },
        }),
      );

      expect(yield* db.videoAsset.findUniqueOrThrow({ where: { fileUploadId } })).toMatchObject({
        status: "Ready",
        muxAssetId,
        playbackId: PLAYBACK_ID,
      });
      expect(yield* db.fileUpload.findUniqueOrThrow({ where: { id: fileUploadId } })).toMatchObject(
        { status: "Uploaded", transformStatus: "Pending" },
      );
      expect(yield* capturedEvents("video_asset_ready")).toHaveLength(1);
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "records each static rendition outcome once and keeps a settled one",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const outcomes = [
        { type: "video.asset.static_rendition.ready", status: "ready", expected: "Ready" },
        { type: "video.asset.static_rendition.errored", status: "errored", expected: "Errored" },
        { type: "video.asset.static_rendition.skipped", status: "skipped", expected: "Skipped" },
      ] as const;
      const seeded = yield* Effect.forEach(outcomes, (outcome) =>
        Effect.map(
          seedVideo({ fileStatus: "Uploaded", status: "Ready", muxAssetId: createId() }),
          (fileUploadId) => ({ ...outcome, fileUploadId }),
        ),
      );
      const settledAssetId = createId();
      const settled = yield* seedVideo({
        fileStatus: "Uploaded",
        status: "Ready",
        muxAssetId: settledAssetId,
        staticRenditionStatus: "Skipped",
      });

      yield* Effect.forEach(seeded, ({ type, status, fileUploadId }) =>
        Effect.flatMap(
          db.videoAsset.findUniqueOrThrow({ where: { fileUploadId } }),
          ({ muxAssetId }) =>
            deliverMuxEvent(
              muxEvent({ type, data: { id: createId(), asset_id: muxAssetId, status } }),
            ),
        ),
      );
      yield* deliverMuxEvent(
        muxEvent({
          type: "video.asset.static_rendition.ready",
          data: { id: createId(), asset_id: settledAssetId, status: "ready" },
        }),
      );

      const stored = yield* Effect.forEach(seeded, ({ fileUploadId }) =>
        db.videoAsset.findUniqueOrThrow({ where: { fileUploadId } }),
      );

      expect(stored.map(({ staticRenditionStatus }) => staticRenditionStatus)).toEqual(
        seeded.map(({ expected }) => expected),
      );
      expect(
        yield* db.videoAsset.findUniqueOrThrow({ where: { fileUploadId: settled } }),
      ).toMatchObject({ staticRenditionStatus: "Skipped" });
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "resolves a track for an asset the row does not know yet through Mux's passthrough",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const mux = yield* MuxTest;
      const jobs = yield* BackgroundJobsTest;

      const muxAssetId = createId();
      const fileUploadId = yield* seedVideo({
        fileStatus: "Pending",
        status: "Uploading",
        muxUploadId: createId(),
      });
      const asset: MuxAsset = {
        id: muxAssetId,
        status: "preparing",
        passthrough: fileUploadId,
        uploadId: null,
        signedPlaybackId: null,
        durationMs: null,
        aspectRatio: null,
        resolutionTier: null,
        errorType: null,
        tracks: [],
        staticRenditionStatus: "pending",
      };

      yield* mux.setAsset(asset);
      yield* deliverMuxEvent(
        muxEvent({
          type: "video.asset.track.ready",
          data: {
            id: "track-1",
            asset_id: muxAssetId,
            type: "text",
            text_source: "generated_vod",
            status: "ready",
            language_code: "en",
          },
        }),
      );

      const scheduled = yield* jobs.getScheduledJobs;

      expect(yield* mux.calls).toEqual([
        { operation: "retrieveAsset", args: { assetId: muxAssetId } },
      ]);
      expect(yield* db.videoAsset.findUniqueOrThrow({ where: { fileUploadId } })).toMatchObject({
        transcriptTrackId: "track-1",
        transcriptStatus: "Pending",
      });
      expect(scheduled.map(({ jobId, payload }) => ({ jobId, payload }))).toEqual([
        { jobId: "fetch-video-transcript", payload: { fileUploadId, trackId: "track-1" } },
      ]);
    }, Effect.provide(testLayer)),
  );

  it.effect(
    "leaves a deleted asset alone when its file is already marked for deletion",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const muxAssetId = createId();
      const fileUploadId = yield* seedVideo({
        fileStatus: "MarkedForDeletion",
        status: "Ready",
        muxAssetId,
      });

      yield* deliverMuxEvent(
        muxEvent({ type: "video.asset.deleted", data: readyAsset(muxAssetId, fileUploadId) }),
      );

      expect(yield* db.videoAsset.findUniqueOrThrow({ where: { fileUploadId } })).toMatchObject({
        status: "Ready",
        errorMessage: null,
      });
    }, Effect.provide(testLayer)),
  );
});
