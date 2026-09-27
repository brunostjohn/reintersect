import { describe, expect, it } from "@effect/vitest";
import { MuxError } from "@reintersect/effect/services";
import {
  AnalyticsTestLayer,
  MuxTest,
  MuxTestLayer,
  PosthogTest,
  S3TestLayer,
} from "@reintersect/effect/test";
import { Cause, Effect, Exit, Layer, Option } from "effect";
import { IngestVideoToMux } from "#jobs/ingestVideoToMux";
import { makeVideoJobTestDatabase } from "#videos/testDatabase";

const FILE_ID = "fileupload1";

const AGENT_VIDEO = {
  status: "Uploaded",
  mimeType: "video/mp4",
  bucket: "agent-attachments-test",
  objectUrl: "org_1/demo.mp4",
  fileName: "demo.mp4",
  createdAt: new Date("2026-09-25T10:00:00.000Z"),
};

const muxFailure = (retryable: boolean) =>
  new MuxError({ operation: "createAsset", reason: "Upstream", retryable, message: "Mux failed" });

const setup = () => {
  const database = makeVideoJobTestDatabase();

  return {
    database,
    layer: Layer.mergeAll(database.layer, MuxTestLayer, S3TestLayer, AnalyticsTestLayer),
  };
};

const muxOperations = Effect.map(MuxTest, (mux) => mux.calls).pipe(
  Effect.flatten,
  Effect.map((calls) => calls.map(({ operation }) => operation)),
);

const capturedEvents = Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents);

describe("IngestVideoToMux", () => {
  it.effect("creates one Mux asset from the presigned agent attachment", () => {
    const { database, layer } = setup();

    return Effect.gen(function* () {
      const mux = yield* MuxTest;

      yield* database.seedFile(FILE_ID, AGENT_VIDEO);
      yield* IngestVideoToMux.run({ fileUploadId: FILE_ID }, Option.none());

      expect(yield* mux.calls).toEqual([
        { operation: "createAssetFromUrl", args: { passthrough: FILE_ID } },
      ]);
      expect(yield* database.video(FILE_ID)).toMatchObject({
        orgId: "org_1",
        status: "Preparing",
        muxAssetId: "asset-1",
      });
      expect(yield* capturedEvents).toEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect.each([
    { label: "a pending upload", file: { ...AGENT_VIDEO, status: "Pending" } },
    { label: "a non-video file", file: { ...AGENT_VIDEO, mimeType: "image/png" } },
    { label: "a composer upload already on Mux", file: { ...AGENT_VIDEO, bucket: "mux" } },
    { label: "a bucket with no stored object", file: { ...AGENT_VIDEO, bucket: "seed-fixtures" } },
  ])("skips $label", ({ file }) => {
    const { database, layer } = setup();

    return Effect.gen(function* () {
      yield* database.seedFile(FILE_ID, file);
      yield* IngestVideoToMux.run({ fileUploadId: FILE_ID }, Option.none());

      expect(yield* muxOperations).toEqual([]);
      expect(yield* database.video(FILE_ID)).toBeUndefined();
    }).pipe(Effect.provide(layer));
  });

  it.effect("skips a missing upload", () => {
    const { layer } = setup();

    return Effect.gen(function* () {
      yield* IngestVideoToMux.run({ fileUploadId: FILE_ID }, Option.none());

      expect(yield* muxOperations).toEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("skips a video that already has a Mux asset", () => {
    const { database, layer } = setup();

    return Effect.gen(function* () {
      yield* database.seedFile(FILE_ID, AGENT_VIDEO);
      yield* database.seedVideo(FILE_ID, { status: "Preparing", muxAssetId: "asset-9" });
      yield* IngestVideoToMux.run({ fileUploadId: FILE_ID }, Option.none());

      expect(yield* muxOperations).toEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("skips a video that Mux processing errored", () => {
    const { database, layer } = setup();

    return Effect.gen(function* () {
      yield* database.seedFile(FILE_ID, AGENT_VIDEO);
      yield* database.seedVideo(FILE_ID, { status: "Errored", muxAssetId: "asset-9" });
      yield* IngestVideoToMux.run({ fileUploadId: FILE_ID }, Option.none());

      expect(yield* muxOperations).toEqual([]);
      expect(yield* database.video(FILE_ID)).toMatchObject({
        status: "Errored",
        muxAssetId: "asset-9",
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("retries a video whose ingest never created a Mux asset", () => {
    const { database, layer } = setup();

    return Effect.gen(function* () {
      const mux = yield* MuxTest;

      yield* database.seedFile(FILE_ID, AGENT_VIDEO);
      yield* database.seedVideo(FILE_ID, {
        orgId: "org_1",
        status: "Errored",
        muxAssetId: null,
        errorMessage: "Mux couldn't process this video",
      });
      yield* IngestVideoToMux.run({ fileUploadId: FILE_ID }, Option.none());

      expect(yield* mux.calls).toEqual([
        { operation: "createAssetFromUrl", args: { passthrough: FILE_ID } },
      ]);
      expect(yield* database.video(FILE_ID)).toMatchObject({
        status: "Preparing",
        muxAssetId: "asset-1",
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("marks a rejected ingest Errored and reports it once", () => {
    const { database, layer } = setup();

    return Effect.gen(function* () {
      const mux = yield* MuxTest;

      yield* database.seedFile(FILE_ID, AGENT_VIDEO);
      yield* mux.failNext("createAssetFromUrl", muxFailure(false));
      yield* IngestVideoToMux.run({ fileUploadId: FILE_ID }, Option.none());

      expect(yield* database.video(FILE_ID)).toMatchObject({
        status: "Errored",
        errorMessage: "Mux couldn't process this video",
      });
      expect(yield* capturedEvents).toEqual([
        expect.objectContaining({
          event: "video_asset_failed",
          properties: expect.objectContaining({
            file_upload_id: FILE_ID,
            source: "agent",
            stage: "ingest",
            reason: "provider",
          }),
        }),
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("lets a retryable Mux failure reach BullMQ", () => {
    const { database, layer } = setup();

    return Effect.gen(function* () {
      const mux = yield* MuxTest;

      yield* database.seedFile(FILE_ID, AGENT_VIDEO);
      yield* mux.failNext("createAssetFromUrl", muxFailure(true));

      const exit = yield* Effect.exit(
        IngestVideoToMux.run({ fileUploadId: FILE_ID }, Option.none()),
      );

      expect(exit).toEqual(Exit.fail(muxFailure(true)));
      expect(yield* database.video(FILE_ID)).toMatchObject({ status: "Preparing" });
      expect(yield* capturedEvents).toEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("marks the video Errored after the final failed attempt", () => {
    const { database, layer } = setup();

    return Effect.gen(function* () {
      yield* database.seedVideo(FILE_ID, { status: "Preparing", muxAssetId: null });
      yield* Option.fromNullable(IngestVideoToMux.onFinalFailure).pipe(
        Effect.flatMap((onFinalFailure) =>
          onFinalFailure({ fileUploadId: FILE_ID }, Cause.fail(muxFailure(true))),
        ),
      );

      expect(yield* database.video(FILE_ID)).toMatchObject({ status: "Errored" });
      expect(yield* capturedEvents).toEqual([]);
    }).pipe(Effect.provide(layer));
  });
});
