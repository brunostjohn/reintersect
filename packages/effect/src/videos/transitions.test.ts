import type { MuxAsset, MuxTrack } from "#services/mux/index";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Layer, Option, TestClock } from "effect";
import { AnalyticsTestLayer } from "#testFixtures/analytics";
import { PosthogTest } from "#testFixtures/posthog";
import { captureVideoOutcome } from "./analytics";
import { applyAssetSnapshot, applyTrackSnapshot, markProcessingTimedOut } from "./assetTransitions";
import { makeVideoTestDatabase } from "./testDatabase";
import { markAssetDeleted, markUploadAssetCreated, markUploadFailed } from "./uploadTransitions";

const FILE_ID = "file_1";

const CREATED_AT = new Date("2026-09-25T10:00:00.000Z");

const TRACK: MuxTrack = {
  id: "track-1",
  type: "text",
  textSource: "generated_vod",
  status: "ready",
  languageCode: "en",
};

const READY: MuxAsset = {
  id: "asset-1",
  status: "ready",
  passthrough: FILE_ID,
  uploadId: "upload-1",
  signedPlaybackId: "playback-1",
  durationMs: 95_400,
  aspectRatio: "9:16",
  resolutionTier: "1080p",
  errorType: null,
  tracks: [TRACK],
  staticRenditionStatus: "ready",
};

const ERRORED: MuxAsset = {
  ...READY,
  status: "errored",
  signedPlaybackId: null,
  errorType: "invalid_input",
  tracks: [],
  staticRenditionStatus: "pending",
};

const withDatabase = () => {
  const database = makeVideoTestDatabase();

  return { database, layer: Layer.merge(database.layer, AnalyticsTestLayer) };
};

const capturedEvents = Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents);

describe("video transitions", () => {
  it.effect("settles asset.ready that arrives before upload.asset_created", () => {
    const { database, layer } = withDatabase();

    return Effect.gen(function* () {
      yield* database.seed({ fileUploadId: FILE_ID, video: { muxUploadId: "upload-1" } });

      const ready = yield* applyAssetSnapshot(READY);
      const created = yield* markUploadAssetCreated({
        fileUploadId: FILE_ID,
        muxAssetId: "asset-1",
      });

      expect(Option.map(ready, ({ becameReady }) => becameReady)).toEqual(Option.some(true));
      expect(created.becameReady).toBe(false);
      expect(yield* database.video(FILE_ID)).toMatchObject({
        status: "Ready",
        muxAssetId: "asset-1",
        playbackId: "playback-1",
        durationMs: 95_400,
        aspectRatio: "9:16",
        resolutionTier: "1080p",
        staticRenditionStatus: "Ready",
        transcriptTrackId: "track-1",
        transcriptStatus: "Pending",
      });
      expect(yield* database.file(FILE_ID)).toMatchObject({
        status: "Uploaded",
        transformStatus: "Pending",
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("moves an upload through asset_created before the asset settles", () => {
    const { database, layer } = withDatabase();

    return Effect.gen(function* () {
      yield* database.seed({ fileUploadId: FILE_ID });

      yield* markUploadAssetCreated({ fileUploadId: FILE_ID, muxAssetId: "asset-1" });
      yield* markUploadAssetCreated({ fileUploadId: FILE_ID, muxAssetId: "asset-other" });

      expect(yield* database.video(FILE_ID)).toMatchObject({
        status: "Preparing",
        muxAssetId: "asset-1",
      });
      expect(yield* database.file(FILE_ID)).toMatchObject({ status: "Uploaded" });
    }).pipe(Effect.provide(layer));
  });

  it.effect("fetches a transcript track that is ready before the asset exactly once", () => {
    const { database, layer } = withDatabase();

    return Effect.gen(function* () {
      yield* database.seed({
        fileUploadId: FILE_ID,
        video: { status: "Preparing", muxAssetId: "asset-1" },
      });

      const early = yield* applyTrackSnapshot({
        fileUploadId: FILE_ID,
        muxAssetId: "asset-1",
        track: TRACK,
      });
      const ready = yield* applyAssetSnapshot(READY);
      const replaced = yield* applyTrackSnapshot({
        fileUploadId: FILE_ID,
        muxAssetId: "asset-1",
        track: { ...TRACK, id: "track-2" },
      });

      expect(early.transcriptTrackToFetch).toEqual(Option.some("track-1"));
      expect(Option.map(ready, (outcome) => outcome.transcriptTrackToFetch)).toEqual(
        Option.some(Option.none()),
      );
      expect(replaced.transcriptTrackToFetch).toEqual(Option.some("track-2"));
    }).pipe(Effect.provide(layer));
  });

  it.effect("ignores a generated track reported for another Mux asset", () => {
    const { database, layer } = withDatabase();

    return Effect.gen(function* () {
      yield* database.seed({
        fileUploadId: FILE_ID,
        video: { status: "Ready", muxAssetId: "asset-1" },
      });

      const foreign = yield* applyTrackSnapshot({
        fileUploadId: FILE_ID,
        muxAssetId: "asset-duplicate",
        track: TRACK,
      });
      const foreignErrored = yield* applyTrackSnapshot({
        fileUploadId: FILE_ID,
        muxAssetId: "asset-duplicate",
        track: { ...TRACK, status: "errored" },
      });

      expect(foreign.transcriptTrackToFetch).toEqual(Option.none());
      expect(foreignErrored.transcriptBecameFailed).toBe(false);
      expect(yield* database.video(FILE_ID)).toMatchObject({
        transcriptTrackId: null,
        transcriptStatus: "Pending",
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("ignores tracks Mux did not generate and fails the transcript on errored", () => {
    const { database, layer } = withDatabase();

    return Effect.gen(function* () {
      yield* database.seed({ fileUploadId: FILE_ID, video: { status: "Ready" } });

      const uploaded = yield* applyTrackSnapshot({
        fileUploadId: FILE_ID,
        muxAssetId: "asset-1",
        track: { ...TRACK, textSource: "uploaded" },
      });

      expect(uploaded.transcriptTrackToFetch).toEqual(Option.none());
      expect(yield* database.video(FILE_ID)).toMatchObject({ transcriptTrackId: null });

      yield* applyTrackSnapshot({
        fileUploadId: FILE_ID,
        muxAssetId: "asset-1",
        track: { ...TRACK, status: "errored" },
      });

      expect(yield* database.video(FILE_ID)).toMatchObject({ transcriptStatus: "Failed" });
    }).pipe(Effect.provide(layer));
  });

  it.effect("fails the transcript once across an errored track redelivery", () => {
    const { database, layer } = withDatabase();

    return Effect.gen(function* () {
      yield* database.seed({
        fileUploadId: FILE_ID,
        createdAt: CREATED_AT,
        video: { status: "Ready", transcriptStatus: "Pending" },
      });

      const errored = {
        fileUploadId: FILE_ID,
        muxAssetId: "asset-1",
        track: { ...TRACK, status: "errored" as const },
      };
      const outcomes = yield* Effect.all([
        applyTrackSnapshot(errored),
        applyTrackSnapshot(errored),
      ]);

      yield* Effect.forEach(outcomes, (outcome) =>
        captureVideoOutcome(outcome, { stage: "processing" }),
      );

      const events = yield* capturedEvents;

      expect(Array.map(outcomes, ({ transcriptBecameFailed }) => transcriptBecameFailed)).toEqual([
        true,
        false,
      ]);
      expect(yield* database.video(FILE_ID)).toMatchObject({ transcriptStatus: "Failed" });
      expect(Array.map(events, ({ event }) => event)).toEqual(["video_transcript_failed"]);
      expect(events[0]?.properties).toMatchObject({ file_upload_id: FILE_ID, category: "mux" });
    }).pipe(Effect.provide(layer));
  });

  it.effect("never regresses Ready to Errored", () => {
    const { database, layer } = withDatabase();

    return Effect.gen(function* () {
      yield* database.seed({
        fileUploadId: FILE_ID,
        video: { status: "Ready", muxAssetId: "asset-1" },
      });

      const errored = yield* applyAssetSnapshot(ERRORED);

      expect(Option.map(errored, ({ becameErrored }) => becameErrored)).toEqual(Option.some(false));
      expect(yield* database.video(FILE_ID)).toMatchObject({ status: "Ready", errorMessage: null });
    }).pipe(Effect.provide(layer));
  });

  it.effect("ignores a snapshot for a Mux asset the row does not own", () => {
    const { database, layer } = withDatabase();

    return Effect.gen(function* () {
      yield* database.seed({
        fileUploadId: FILE_ID,
        video: { status: "Preparing", muxAssetId: "asset-1" },
      });

      const duplicate = { ...READY, id: "asset-duplicate", uploadId: null };
      const ready = yield* applyAssetSnapshot(duplicate);
      const errored = yield* applyAssetSnapshot({ ...ERRORED, id: "asset-duplicate" });

      expect(Option.map(ready, ({ becameReady }) => becameReady)).toEqual(Option.some(false));
      expect(Option.map(errored, ({ becameErrored }) => becameErrored)).toEqual(Option.some(false));
      expect(yield* database.video(FILE_ID)).toMatchObject({
        status: "Preparing",
        muxAssetId: "asset-1",
        playbackId: null,
        staticRenditionStatus: "Pending",
        transcriptTrackId: null,
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("records a processing failure with the closed error message", () => {
    const { database, layer } = withDatabase();

    return Effect.gen(function* () {
      yield* database.seed({ fileUploadId: FILE_ID, video: { status: "Preparing" } });

      const errored = yield* applyAssetSnapshot(ERRORED);

      expect(errored).toEqual(
        Option.some({
          fileUploadId: FILE_ID,
          becameReady: false,
          becameErrored: true,
          failureReason: Option.some("invalid_input"),
          transcriptTrackToFetch: Option.none(),
          transcriptBecameFailed: false,
        }),
      );
      expect(yield* database.video(FILE_ID)).toMatchObject({
        status: "Errored",
        errorMessage: "This video format isn't supported",
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("keeps a settled static rendition and ignores rows from other stacks", () => {
    const { database, layer } = withDatabase();

    return Effect.gen(function* () {
      yield* database.seed({ fileUploadId: FILE_ID, video: { staticRenditionStatus: "Skipped" } });

      yield* applyAssetSnapshot({ ...READY, staticRenditionStatus: "errored" });

      const foreign = yield* applyAssetSnapshot({
        ...READY,
        id: "asset-foreign",
        passthrough: "file_foreign",
        uploadId: "upload-foreign",
      });

      expect(yield* database.video(FILE_ID)).toMatchObject({ staticRenditionStatus: "Skipped" });
      expect(foreign).toEqual(Option.none());
    }).pipe(Effect.provide(layer));
  });

  it.effect("captures video_asset_ready once across a redelivery", () => {
    const { database, layer } = withDatabase();

    return Effect.gen(function* () {
      yield* database.seed({
        fileUploadId: FILE_ID,
        createdAt: CREATED_AT,
        video: { status: "Preparing", createdAt: new Date(CREATED_AT.getTime() + 30_000) },
      });
      yield* TestClock.setTime(CREATED_AT.getTime() + 42_000);

      const outcomes = yield* Effect.all([applyAssetSnapshot(READY), applyAssetSnapshot(READY)]);

      yield* Effect.forEach(Array.getSomes(outcomes), (outcome) =>
        captureVideoOutcome(outcome, { stage: "processing" }),
      );

      const events = yield* capturedEvents;

      expect(Array.map(events, ({ event }) => event)).toEqual(["video_asset_ready"]);
      expect(events[0]).toMatchObject({
        distinctId: "user_1",
        properties: {
          file_upload_id: FILE_ID,
          source: "direct_upload",
          duration_seconds: 95,
          duration_bucket: "30s_2m",
          resolution_tier: "1080p",
          orientation: "portrait",
          processing_seconds: 42,
          member_id: "member_1",
        },
      });
      expect(JSON.stringify(events)).not.toMatch(/asset-1|playback-1|upload-1/);
    }).pipe(Effect.provide(layer));
  });

  it.effect("fails an upload once and captures video_asset_failed once", () => {
    const { database, layer } = withDatabase();

    return Effect.gen(function* () {
      yield* database.seed({ fileUploadId: FILE_ID });

      const outcomes = yield* Effect.all([
        markUploadFailed({ fileUploadId: FILE_ID, reason: "TimedOut" }),
        markUploadFailed({ fileUploadId: FILE_ID, reason: "TimedOut" }),
      ]);

      yield* Effect.forEach(outcomes, (outcome) =>
        captureVideoOutcome(outcome, { stage: "upload" }),
      );

      const events = yield* capturedEvents;

      expect(Array.map(outcomes, ({ becameErrored }) => becameErrored)).toEqual([true, false]);
      expect(yield* database.video(FILE_ID)).toMatchObject({
        status: "Errored",
        errorMessage: "This upload timed out",
      });
      expect(yield* database.file(FILE_ID)).toMatchObject({ status: "Failed" });
      expect(Array.map(events, ({ event }) => event)).toEqual(["video_asset_failed"]);
      expect(events[0]?.properties).toMatchObject({
        file_upload_id: FILE_ID,
        source: "direct_upload",
        stage: "upload",
        reason: "timed_out",
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("leaves a video marked for deletion alone when Mux deletes the asset", () => {
    const { database, layer } = withDatabase();

    return Effect.gen(function* () {
      yield* database.seed({
        fileUploadId: FILE_ID,
        video: { status: "Ready" },
        file: { status: "MarkedForDeletion" },
      });
      yield* database.seed({
        fileUploadId: "file_2",
        video: { status: "Ready" },
        file: { status: "Uploaded" },
      });

      const kept = yield* markAssetDeleted({ fileUploadId: FILE_ID });
      const removed = yield* markAssetDeleted({ fileUploadId: "file_2" });

      expect(kept.becameErrored).toBe(false);
      expect(yield* database.video(FILE_ID)).toMatchObject({ status: "Ready" });
      expect(removed.becameErrored).toBe(true);
      expect(yield* database.video("file_2")).toMatchObject({
        status: "Errored",
        errorMessage: "This video was removed",
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("times out a Preparing asset once and leaves a Ready asset alone", () => {
    const { database, layer } = withDatabase();

    return Effect.gen(function* () {
      yield* database.seed({ fileUploadId: FILE_ID, video: { status: "Preparing" } });
      yield* database.seed({ fileUploadId: "file_2", video: { status: "Ready" } });

      const outcomes = yield* Effect.all([
        markProcessingTimedOut({ fileUploadId: FILE_ID }),
        markProcessingTimedOut({ fileUploadId: FILE_ID }),
      ]);
      const ready = yield* markProcessingTimedOut({ fileUploadId: "file_2" });

      expect(Array.map(outcomes, ({ becameErrored }) => becameErrored)).toEqual([true, false]);
      expect(outcomes[0]?.failureReason).toEqual(Option.some("timed_out"));
      expect(yield* database.video(FILE_ID)).toMatchObject({
        status: "Errored",
        errorMessage: "Processing timed out",
      });
      expect(ready.becameErrored).toBe(false);
      expect(yield* database.video("file_2")).toMatchObject({ status: "Ready" });
    }).pipe(Effect.provide(layer));
  });
});
