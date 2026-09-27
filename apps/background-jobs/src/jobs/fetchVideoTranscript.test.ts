import type { MuxAsset } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { AnalyticsTestLayer, MuxTest, MuxTestLayer, PosthogTest } from "@reintersect/effect/test";
import { Cause, Effect, Exit, Layer, Option } from "effect";
import { FetchVideoTranscript } from "#jobs/fetchVideoTranscript";
import { SearchSyncSchedulerLive } from "#services/searchSyncScheduler";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";
import { makeVideoJobTestDatabase } from "#videos/testDatabase";

const FILE_ID = "fileupload1";

const TRACK_ID = "track-1";

const PAYLOAD = { fileUploadId: FILE_ID, trackId: TRACK_ID };

const VTT = `WEBVTT

00:00.000 --> 00:02.500
Hello there

00:02.500 --> 00:05.000
General Kenobi
`;

const READY_VIDEO = {
  status: "Ready",
  muxAssetId: "asset-1",
  playbackId: "playback-1",
  durationMs: 95_400,
  transcriptStatus: "Pending",
  transcriptTrackId: TRACK_ID,
};

const ASSET: MuxAsset = {
  id: "asset-1",
  status: "ready",
  passthrough: FILE_ID,
  uploadId: null,
  signedPlaybackId: "playback-1",
  durationMs: 95_400,
  aspectRatio: "16:9",
  resolutionTier: "1080p",
  errorType: null,
  tracks: [
    {
      id: TRACK_ID,
      type: "text",
      textSource: "generated_vod",
      status: "ready",
      languageCode: "en",
    },
  ],
  staticRenditionStatus: "pending",
};

const setup = () => {
  const database = makeVideoJobTestDatabase();

  return {
    database,
    layer: Layer.mergeAll(
      database.layer,
      MuxTestLayer,
      AnalyticsTestLayer,
      SearchSyncSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
    ),
  };
};

const muxOperations = Effect.flatMap(MuxTest, (mux) => mux.calls).pipe(
  Effect.map((calls) => calls.map(({ operation }) => operation)),
);

const capturedEvents = Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents);

const scheduledJobIds = Effect.flatMap(BackgroundJobsTest, (jobs) => jobs.getScheduledJobs).pipe(
  Effect.map((jobs) => jobs.map(({ jobId }) => jobId)),
);

describe("FetchVideoTranscript", () => {
  it.effect("skips a transcript that is already Ready for the track", () => {
    const { database, layer } = setup();

    return Effect.gen(function* () {
      yield* database.seedVideo(FILE_ID, { ...READY_VIDEO, transcriptStatus: "Ready" });
      yield* FetchVideoTranscript.run(PAYLOAD, Option.none());

      expect(yield* muxOperations).toEqual([]);
      expect(yield* scheduledJobIds).toEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("snapshots the asset when the playback id is not stored yet", () => {
    const { database, layer } = setup();

    return Effect.gen(function* () {
      const mux = yield* MuxTest;

      yield* database.seedVideo(FILE_ID, {
        ...READY_VIDEO,
        status: "Preparing",
        playbackId: null,
        transcriptTrackId: null,
      });
      yield* mux.setAsset(ASSET);
      yield* mux.setVtt("playback-1", TRACK_ID, VTT);
      yield* FetchVideoTranscript.run(PAYLOAD, Option.none());

      expect(yield* mux.calls).toEqual([
        { operation: "retrieveAsset", args: { assetId: "asset-1" } },
        { operation: "fetchTextTrackVtt", args: { playbackId: "playback-1", trackId: TRACK_ID } },
      ]);
      expect(yield* database.video(FILE_ID)).toMatchObject({
        status: "Ready",
        playbackId: "playback-1",
        transcriptStatus: "Ready",
        transcriptTrackId: TRACK_ID,
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("reports the video ready when its own snapshot settles the asset", () => {
    const { database, layer } = setup();

    return Effect.gen(function* () {
      const mux = yield* MuxTest;

      yield* database.seedFile(FILE_ID, { bucket: "agent-attachments", createdAt: new Date(0) });
      yield* database.seedVideo(FILE_ID, {
        ...READY_VIDEO,
        status: "Preparing",
        playbackId: null,
        transcriptTrackId: null,
      });
      yield* mux.setAsset(ASSET);
      yield* mux.setVtt("playback-1", TRACK_ID, VTT);
      yield* FetchVideoTranscript.run(PAYLOAD, Option.none());

      expect(yield* capturedEvents).toEqual([
        expect.objectContaining({
          event: "video_asset_ready",
          properties: expect.objectContaining({
            file_upload_id: FILE_ID,
            source: "agent",
            duration_bucket: "30s_2m",
            resolution_tier: "1080p",
          }),
        }),
        expect.objectContaining({ event: "video_transcript_ready" }),
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("fails for a retry while Mux has no playback id", () => {
    const { database, layer } = setup();

    return Effect.gen(function* () {
      const mux = yield* MuxTest;

      yield* database.seedVideo(FILE_ID, { ...READY_VIDEO, status: "Preparing", playbackId: null });
      yield* mux.setAsset({ ...ASSET, status: "preparing", signedPlaybackId: null, tracks: [] });

      const exit = yield* Effect.exit(FetchVideoTranscript.run(PAYLOAD, Option.none()));

      expect(Exit.isFailure(exit)).toBe(true);
      expect(Exit.isFailure(exit) && Cause.failureOption(exit.cause)).toEqual(
        Option.some(expect.objectContaining({ _tag: "VideoPlaybackPendingError" })),
      );
      expect(yield* database.video(FILE_ID)).toMatchObject({ transcriptStatus: "Pending" });
    }).pipe(Effect.provide(layer));
  });

  it.effect(
    "persists the cues, flips the transcript, schedules search sync and reports once",
    () => {
      const { database, layer } = setup();

      return Effect.gen(function* () {
        const mux = yield* MuxTest;

        yield* database.seedVideo(FILE_ID, READY_VIDEO);
        yield* mux.setVtt("playback-1", TRACK_ID, VTT);
        yield* FetchVideoTranscript.run(PAYLOAD, Option.none());
        yield* FetchVideoTranscript.run(PAYLOAD, Option.none());

        expect(yield* database.cues(FILE_ID)).toEqual([
          { fileUploadId: FILE_ID, seq: 0, startMs: 0, endMs: 2500, text: "Hello there" },
          { fileUploadId: FILE_ID, seq: 1, startMs: 2500, endMs: 5000, text: "General Kenobi" },
        ]);
        expect(yield* database.video(FILE_ID)).toMatchObject({
          transcriptStatus: "Ready",
          transcriptTrackId: TRACK_ID,
        });
        expect(yield* database.derivativeResets).toEqual([FILE_ID]);
        expect(yield* scheduledJobIds).toEqual(["sync-asset-to-meilisearch"]);
        expect(yield* capturedEvents).toEqual([
          expect.objectContaining({
            event: "video_transcript_ready",
            properties: expect.objectContaining({
              file_upload_id: FILE_ID,
              cue_count: 2,
              duration_bucket: "30s_2m",
            }),
          }),
        ]);
      }).pipe(Effect.provide(layer));
    },
  );

  it.effect("marks the transcript Failed and reports a missing track once", () => {
    const { database, layer } = setup();

    return Effect.gen(function* () {
      yield* database.seedFile(FILE_ID, {});
      yield* database.seedVideo(FILE_ID, READY_VIDEO);
      yield* FetchVideoTranscript.run(PAYLOAD, Option.none());
      yield* FetchVideoTranscript.run(PAYLOAD, Option.none());

      expect(yield* database.video(FILE_ID)).toMatchObject({ transcriptStatus: "Failed" });
      expect(yield* scheduledJobIds).toEqual([]);
      expect(yield* capturedEvents).toEqual([
        expect.objectContaining({
          event: "video_transcript_failed",
          properties: expect.objectContaining({ file_upload_id: FILE_ID, category: "mux" }),
        }),
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("marks the transcript Failed without reporting after the final failed attempt", () => {
    const { database, layer } = setup();

    return Effect.gen(function* () {
      yield* database.seedFile(FILE_ID, {});
      yield* database.seedVideo(FILE_ID, READY_VIDEO);
      yield* Option.fromNullable(FetchVideoTranscript.onFinalFailure).pipe(
        Effect.flatMap((onFinalFailure) => onFinalFailure(PAYLOAD, Cause.die("boom"))),
      );

      expect(yield* database.video(FILE_ID)).toMatchObject({ transcriptStatus: "Failed" });
      expect(yield* capturedEvents).toEqual([]);
    }).pipe(Effect.provide(layer));
  });
});
