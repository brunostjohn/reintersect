import type { MuxAsset, MuxDirectUpload } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { MuxError } from "@reintersect/effect/services";
import { MuxTest, MuxTestLayer, PosthogTest, S3TestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option, TestClock } from "effect";
import { ReconcileVideoAssets } from "#jobs/reconcileVideoAssets";
import { ImageTransformSchedulerLive } from "#services/imageTransformScheduler";
import { SearchSyncSchedulerLive } from "#services/searchSyncScheduler";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { VideoSchedulerLive } from "#videos/videoScheduler";

const NOW_MS = Date.parse("2026-09-25T12:00:00.000Z");

const minutesAgo = (minutes: number) => new Date(NOW_MS - minutes * 60_000);

const hoursAgo = (hours: number) => minutesAgo(hours * 60);

const TRACK = {
  id: "track-1",
  type: "text",
  textSource: "generated_vod",
  status: "ready",
  languageCode: "en",
} as const;

const readyAsset = (fileUploadId: string, muxAssetId: string): MuxAsset => ({
  id: muxAssetId,
  status: "ready",
  passthrough: fileUploadId,
  uploadId: null,
  signedPlaybackId: `playback-${fileUploadId}`,
  durationMs: 95_400,
  aspectRatio: "16:9",
  resolutionTier: "1080p",
  errorType: null,
  tracks: [TRACK],
  staticRenditionStatus: "ready",
});

const directUpload = (id: string, status: MuxDirectUpload["status"]): MuxDirectUpload => ({
  id,
  status,
  assetId: status === "asset_created" ? `asset-${id}` : null,
  passthrough: null,
});

const testLayer = () =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    MuxTestLayer,
    S3TestLayer,
    Layer.mergeAll(VideoSchedulerLive, ImageTransformSchedulerLive, SearchSyncSchedulerLive).pipe(
      Layer.provideMerge(BackgroundJobsTestLayer),
    ),
  );

interface SeedFileOptions {
  readonly bucket: string;
  readonly createdAt: Date;
  readonly status: "Pending" | "Uploaded";
}

const seedFile = Effect.fn("test.seedFile")(function* ({
  bucket,
  createdAt,
  status,
}: SeedFileOptions) {
  const db = yield* PrismaService;

  const id = createId();
  yield* db.fileUpload.create({
    data: {
      id,
      fileName: `${id}.mp4`,
      mimeType: "video/mp4",
      fileSize: 1024,
      memberId: BRUNO_MEMBER_ID,
      uploadLocation: null,
      bucket,
      objectUrl: `${REINTERSECT_ORG_ID}/${id}.mp4`,
      status,
      createdAt,
      updatedAt: createdAt,
    },
  });

  return id;
});

interface SeedVideoOptions {
  readonly status: "Uploading" | "Preparing" | "Ready";
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly muxUploadId?: string;
  readonly muxAssetId?: string;
  readonly transcriptTrackId?: string;
  readonly transcriptStatus?: "Pending" | "Ready";
  readonly staticRenditionStatus?: "Pending" | "Ready";
}

const seedVideo = Effect.fn("test.seedVideo")(function* (options: SeedVideoOptions) {
  const db = yield* PrismaService;

  const id = yield* seedFile({
    bucket: "mux",
    createdAt: options.createdAt,
    status: options.status === "Uploading" ? "Pending" : "Uploaded",
  });
  yield* db.videoAsset.create({
    data: { fileUploadId: id, orgId: REINTERSECT_ORG_ID, ...options },
  });

  return id;
});

const loadVideo = Effect.fn("test.loadVideo")(function* (fileUploadId: string) {
  const db = yield* PrismaService;

  return yield* db.videoAsset.findUniqueOrThrow({
    where: { fileUploadId },
    include: { fileUpload: { select: { status: true, transformStatus: true } } },
  });
});

const runJob = Effect.gen(function* () {
  yield* TestClock.setTime(NOW_MS);
  yield* ReconcileVideoAssets.run({}, Option.none());
});

const scheduledJobs = Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs).pipe(
  Effect.map((jobs) => jobs.map(({ jobId, payload }) => ({ jobId, payload }))),
);

const capturedEvents = Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents).pipe(
  Effect.map((events) => events.map(({ event, properties }) => ({ event, properties }))),
);

const muxOperations = Effect.flatMap(MuxTest, (mux) => mux.calls).pipe(
  Effect.map((calls) => calls.map(({ operation }) => operation)),
);

describe("ReconcileVideoAssets", () => {
  it.effect("returns without touching Mux or the queue when every sweep is empty", () =>
    Effect.gen(function* () {
      yield* runJob;

      expect(yield* muxOperations).toEqual([]);
      expect(yield* scheduledJobs).toEqual([]);
    }).pipe(Effect.provide(testLayer())),
  );
});

describe("ReconcileVideoAssets stuck uploads", () => {
  it.effect("moves an upload whose asset Mux created to Preparing", () =>
    Effect.gen(function* () {
      const mux = yield* MuxTest;

      const id = yield* seedVideo({
        status: "Uploading",
        muxUploadId: "upload-created",
        createdAt: minutesAgo(10),
        updatedAt: minutesAgo(10),
      });
      yield* mux.setUpload(directUpload("upload-created", "asset_created"));
      yield* runJob;

      expect(yield* loadVideo(id)).toMatchObject({
        status: "Preparing",
        muxAssetId: "asset-upload-created",
        fileUpload: { status: "Uploaded" },
      });
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("fails errored and cancelled uploads and reports only the errored one", () =>
    Effect.gen(function* () {
      const mux = yield* MuxTest;

      const errored = yield* seedVideo({
        status: "Uploading",
        muxUploadId: "upload-errored",
        createdAt: minutesAgo(10),
        updatedAt: minutesAgo(10),
      });
      const cancelled = yield* seedVideo({
        status: "Uploading",
        muxUploadId: "upload-cancelled",
        createdAt: minutesAgo(10),
        updatedAt: minutesAgo(10),
      });
      yield* mux.setUpload(directUpload("upload-errored", "errored"));
      yield* mux.setUpload(directUpload("upload-cancelled", "cancelled"));
      yield* runJob;

      expect(yield* loadVideo(errored)).toMatchObject({
        status: "Errored",
        errorMessage: "This upload failed",
        fileUpload: { status: "Failed" },
      });
      expect(yield* loadVideo(cancelled)).toMatchObject({
        status: "Errored",
        errorMessage: "This upload was cancelled",
      });
      expect(yield* capturedEvents).toEqual([
        {
          event: "video_asset_failed",
          properties: expect.objectContaining({
            file_upload_id: errored,
            source: "direct_upload",
            stage: "upload",
            reason: "provider",
          }),
        },
      ]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("times out an upload still waiting after the upload window", () =>
    Effect.gen(function* () {
      const mux = yield* MuxTest;

      const expired = yield* seedVideo({
        status: "Uploading",
        muxUploadId: "upload-expired",
        createdAt: hoursAgo(26),
        updatedAt: minutesAgo(10),
      });
      const waiting = yield* seedVideo({
        status: "Uploading",
        muxUploadId: "upload-waiting",
        createdAt: hoursAgo(2),
        updatedAt: minutesAgo(10),
      });
      yield* mux.setUpload(directUpload("upload-expired", "waiting"));
      yield* mux.setUpload(directUpload("upload-waiting", "waiting"));
      yield* runJob;

      expect(yield* loadVideo(expired)).toMatchObject({
        status: "Errored",
        errorMessage: "This upload timed out",
      });
      expect(yield* loadVideo(waiting)).toMatchObject({ status: "Uploading" });
      expect(yield* capturedEvents).toEqual([
        {
          event: "video_asset_failed",
          properties: expect.objectContaining({ file_upload_id: expired, reason: "timed_out" }),
        },
      ]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("skips uploads touched within the stale window", () =>
    Effect.gen(function* () {
      yield* seedVideo({
        status: "Uploading",
        muxUploadId: "upload-fresh",
        createdAt: minutesAgo(1),
        updatedAt: minutesAgo(1),
      });
      yield* runJob;

      expect(yield* muxOperations).toEqual([]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("fails an upload Mux no longer knows without reporting it", () =>
    Effect.gen(function* () {
      const missing = yield* seedVideo({
        status: "Uploading",
        muxUploadId: "upload-missing",
        createdAt: minutesAgo(20),
        updatedAt: minutesAgo(20),
      });
      yield* runJob;

      expect(yield* loadVideo(missing)).toMatchObject({
        status: "Errored",
        errorMessage: "This upload failed",
        fileUpload: { status: "Failed" },
      });
      expect(yield* capturedEvents).toEqual([]);
    }).pipe(Effect.provide(testLayer())),
  );
});

describe("ReconcileVideoAssets stuck assets", () => {
  it.effect("settles a ready asset and schedules the poster, search sync and transcript", () =>
    Effect.gen(function* () {
      const mux = yield* MuxTest;

      const id = yield* seedVideo({
        status: "Preparing",
        muxAssetId: "asset-ready",
        createdAt: minutesAgo(30),
        updatedAt: minutesAgo(10),
      });
      yield* mux.setAsset(readyAsset(id, "asset-ready"));
      yield* runJob;

      expect(yield* loadVideo(id)).toMatchObject({
        status: "Ready",
        playbackId: `playback-${id}`,
        transcriptTrackId: TRACK.id,
        fileUpload: { transformStatus: "Pending" },
      });
      expect(yield* scheduledJobs).toEqual([
        { jobId: "transform-image", payload: { target: { _tag: "file", fileUploadId: id } } },
        { jobId: "sync-asset-to-meilisearch", payload: { fileUploadId: id } },
        { jobId: "fetch-video-transcript", payload: { fileUploadId: id, trackId: TRACK.id } },
      ]);
      expect(yield* capturedEvents).toEqual([
        {
          event: "video_asset_ready",
          properties: expect.objectContaining({ file_upload_id: id, source: "direct_upload" }),
        },
      ]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("keeps reconciling the batch when one row fails", () =>
    Effect.gen(function* () {
      const mux = yield* MuxTest;

      const broken = yield* seedVideo({
        status: "Preparing",
        muxAssetId: "asset-broken",
        createdAt: minutesAgo(30),
        updatedAt: minutesAgo(20),
      });
      const ready = yield* seedVideo({
        status: "Preparing",
        muxAssetId: "asset-ready",
        createdAt: minutesAgo(30),
        updatedAt: minutesAgo(10),
      });
      yield* mux.setAsset(readyAsset(broken, "asset-broken"));
      yield* mux.setAsset(readyAsset(ready, "asset-ready"));
      yield* mux.failNext(
        "retrieveAsset",
        new MuxError({
          operation: "retrieveAsset",
          reason: "InvalidResponse",
          retryable: false,
          message: "Mux retrieveAsset returned an unexpected body",
        }),
      );
      yield* runJob;

      expect(yield* loadVideo(broken)).toMatchObject({ status: "Preparing" });
      expect(yield* loadVideo(ready)).toMatchObject({ status: "Ready" });
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("times out an asset Mux still reports preparing after the processing window", () =>
    Effect.gen(function* () {
      const mux = yield* MuxTest;

      const slow = yield* seedVideo({
        status: "Preparing",
        muxAssetId: "asset-slow",
        createdAt: hoursAgo(50),
        updatedAt: hoursAgo(25),
      });
      const gone = yield* seedVideo({
        status: "Preparing",
        muxAssetId: "asset-gone",
        createdAt: hoursAgo(50),
        updatedAt: hoursAgo(25),
      });
      yield* mux.setAsset({
        ...readyAsset(slow, "asset-slow"),
        status: "preparing",
        signedPlaybackId: null,
        tracks: [],
        staticRenditionStatus: "pending",
      });
      yield* runJob;

      expect(yield* muxOperations).toEqual(["retrieveAsset", "retrieveAsset"]);
      expect(yield* loadVideo(slow)).toMatchObject({
        status: "Errored",
        errorMessage: "Processing timed out",
      });
      expect(yield* loadVideo(gone)).toMatchObject({
        status: "Errored",
        errorMessage: "Processing timed out",
      });
      expect(yield* capturedEvents).toHaveLength(2);
      expect(yield* capturedEvents).toEqual(
        expect.arrayContaining(
          [slow, gone].map((id) => ({
            event: "video_asset_failed",
            properties: expect.objectContaining({
              file_upload_id: id,
              stage: "processing",
              reason: "timed_out",
            }),
          })),
        ),
      );
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("settles a long-preparing asset that Mux reports ready instead of timing it out", () =>
    Effect.gen(function* () {
      const mux = yield* MuxTest;

      const id = yield* seedVideo({
        status: "Preparing",
        muxAssetId: "asset-late",
        createdAt: hoursAgo(30),
        updatedAt: hoursAgo(25),
      });
      yield* mux.setAsset(readyAsset(id, "asset-late"));
      yield* runJob;

      expect(yield* loadVideo(id)).toMatchObject({ status: "Ready", errorMessage: null });
      expect(yield* capturedEvents).toEqual([
        {
          event: "video_asset_ready",
          properties: expect.objectContaining({ file_upload_id: id }),
        },
      ]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("keeps a long upload that just started preparing when it is past the timeout", () =>
    Effect.gen(function* () {
      const mux = yield* MuxTest;

      const id = yield* seedVideo({
        status: "Preparing",
        muxAssetId: "asset-fresh-flip",
        createdAt: hoursAgo(26),
        updatedAt: minutesAgo(10),
      });
      yield* mux.setAsset({
        ...readyAsset(id, "asset-fresh-flip"),
        status: "preparing",
        signedPlaybackId: null,
        tracks: [],
        staticRenditionStatus: "pending",
      });
      yield* runJob;

      expect(yield* loadVideo(id)).toMatchObject({ status: "Preparing" });
      expect(yield* capturedEvents).toEqual([]);
    }).pipe(Effect.provide(testLayer())),
  );
});

describe("ReconcileVideoAssets pending static renditions", () => {
  it.effect("repolls a Ready video whose static rendition event was lost", () =>
    Effect.gen(function* () {
      const mux = yield* MuxTest;

      const lost = yield* seedVideo({
        status: "Ready",
        muxAssetId: "asset-rendition",
        transcriptStatus: "Ready",
        createdAt: minutesAgo(30),
        updatedAt: minutesAgo(10),
      });
      const abandoned = yield* seedVideo({
        status: "Ready",
        muxAssetId: "asset-abandoned",
        transcriptStatus: "Ready",
        createdAt: hoursAgo(30),
        updatedAt: hoursAgo(25),
      });
      yield* mux.setAsset({ ...readyAsset(lost, "asset-rendition"), tracks: [] });
      yield* mux.setAsset({ ...readyAsset(abandoned, "asset-abandoned"), tracks: [] });
      yield* runJob;

      expect(yield* muxOperations).toEqual(["retrieveAsset"]);
      expect(yield* loadVideo(lost)).toMatchObject({
        status: "Ready",
        staticRenditionStatus: "Ready",
      });
      expect(yield* loadVideo(abandoned)).toMatchObject({ staticRenditionStatus: "Pending" });
      expect(yield* scheduledJobs).toEqual([]);
      expect(yield* capturedEvents).toEqual([]);
    }).pipe(Effect.provide(testLayer())),
  );
});

describe("ReconcileVideoAssets pending transcripts", () => {
  it.effect("records a ready generated track and schedules its fetch", () =>
    Effect.gen(function* () {
      const mux = yield* MuxTest;

      const id = yield* seedVideo({
        status: "Ready",
        muxAssetId: "asset-track",
        createdAt: minutesAgo(30),
        updatedAt: minutesAgo(10),
      });
      yield* mux.setAsset(readyAsset(id, "asset-track"));
      yield* runJob;

      expect(yield* loadVideo(id)).toMatchObject({
        transcriptStatus: "Pending",
        transcriptTrackId: TRACK.id,
        staticRenditionStatus: "Ready",
      });
      expect(yield* scheduledJobs).toEqual([
        { jobId: "fetch-video-transcript", payload: { fileUploadId: id, trackId: TRACK.id } },
      ]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("reschedules a fetch that was lost after the track was recorded", () =>
    Effect.gen(function* () {
      const mux = yield* MuxTest;

      const id = yield* seedVideo({
        status: "Ready",
        muxAssetId: "asset-lost",
        transcriptTrackId: TRACK.id,
        createdAt: minutesAgo(30),
        updatedAt: minutesAgo(10),
      });
      yield* mux.setAsset(readyAsset(id, "asset-lost"));
      yield* runJob;

      expect(yield* scheduledJobs).toEqual([
        { jobId: "fetch-video-transcript", payload: { fileUploadId: id, trackId: TRACK.id } },
      ]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("fails the transcript of an errored generated track and reports it once", () =>
    Effect.gen(function* () {
      const mux = yield* MuxTest;

      const id = yield* seedVideo({
        status: "Ready",
        muxAssetId: "asset-errored-track",
        createdAt: minutesAgo(30),
        updatedAt: minutesAgo(10),
      });
      yield* mux.setAsset({
        ...readyAsset(id, "asset-errored-track"),
        tracks: [{ ...TRACK, status: "errored" }],
      });
      yield* runJob;
      yield* runJob;

      expect(yield* loadVideo(id)).toMatchObject({ transcriptStatus: "Failed" });
      expect(yield* scheduledJobs).toEqual([]);
      expect(yield* capturedEvents).toEqual([
        {
          event: "video_transcript_failed",
          properties: expect.objectContaining({ file_upload_id: id, category: "mux" }),
        },
      ]);
    }).pipe(Effect.provide(testLayer())),
  );

  it.effect("settles a video without a generated track only after the transcript wait", () =>
    Effect.gen(function* () {
      const mux = yield* MuxTest;

      const silent = yield* seedVideo({
        status: "Ready",
        muxAssetId: "asset-silent",
        createdAt: hoursAgo(3),
        updatedAt: hoursAgo(2),
      });
      const recent = yield* seedVideo({
        status: "Ready",
        muxAssetId: "asset-recent",
        createdAt: minutesAgo(30),
        updatedAt: minutesAgo(10),
      });
      yield* mux.setAsset({ ...readyAsset(silent, "asset-silent"), tracks: [] });
      yield* mux.setAsset({ ...readyAsset(recent, "asset-recent"), tracks: [] });
      yield* runJob;

      expect(yield* loadVideo(silent)).toMatchObject({ transcriptStatus: "None" });
      expect(yield* loadVideo(recent)).toMatchObject({ transcriptStatus: "Pending" });
      expect(yield* scheduledJobs).toEqual([]);
    }).pipe(Effect.provide(testLayer())),
  );
});

describe("ReconcileVideoAssets orphan agent videos", () => {
  it.effect("schedules ingest only for attached agent-attachment videos in the orphan window", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const attach = (fileUploadId: string) =>
        db.memberAgentConversationAttachment.create({ data: { fileUploadId, position: 0 } });
      const agentVideo = (createdAt: Date) =>
        seedFile({ bucket: "agent-attachments-test", createdAt, status: "Uploaded" });

      const orphan = yield* agentVideo(minutesAgo(30));
      yield* agentVideo(minutesAgo(30));
      const fresh = yield* agentVideo(minutesAgo(1));
      const stale = yield* agentVideo(hoursAgo(24 * 8));
      const direct = yield* seedFile({
        bucket: "mux",
        createdAt: minutesAgo(30),
        status: "Uploaded",
      });
      const unsupported = yield* seedFile({
        bucket: "seed-fixtures",
        createdAt: minutesAgo(30),
        status: "Uploaded",
      });
      const ingested = yield* agentVideo(minutesAgo(30));

      yield* Effect.forEach([orphan, fresh, stale, direct, unsupported, ingested], attach);
      yield* db.videoAsset.create({
        data: {
          fileUploadId: ingested,
          orgId: REINTERSECT_ORG_ID,
          status: "Ready",
          updatedAt: minutesAgo(1),
        },
      });
      yield* runJob;

      expect(yield* scheduledJobs).toEqual([
        { jobId: "ingest-video-to-mux", payload: { fileUploadId: orphan } },
      ]);
    }).pipe(Effect.provide(testLayer())),
  );
});
