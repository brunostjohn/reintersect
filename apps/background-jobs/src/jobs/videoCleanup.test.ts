import type { FileUploadStatus } from "@reintersect/database/generatedClient";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { MuxError } from "@reintersect/effect/services";
import { MuxTest, MuxTestLayer } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Exit, Layer } from "effect";
import { videoCleanupDeleters } from "./videoCleanup";

const muxFailure = (reason: MuxError["reason"]) =>
  new MuxError({ operation: "deleteAsset", reason, retryable: false, message: "Mux failed" });

const UnsharedVideos = Layer.succeed(PrismaService, {
  videoAsset: { findUnique: () => Effect.succeed(null) },
} as never);

const TestLayer = Layer.merge(MuxTestLayer, UnsharedVideos);

const SharedLayer = Layer.merge(MuxTestLayer, createAllDbsLayer({ seed: true }));

interface SeedVideoOptions {
  readonly id: string;
  readonly orgId: string;
  readonly muxAssetId: string | null;
  readonly status?: FileUploadStatus;
}

const seedVideo = ({ id, orgId, muxAssetId, status = "Uploaded" }: SeedVideoOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.fileUpload.create({
      data: {
        id,
        fileName: "walkthrough.mp4",
        mimeType: "video/mp4",
        fileSize: 1024,
        memberId: BRUNO_MEMBER_ID,
        bucket: "mux",
        objectUrl: "upload-1",
        status,
      },
    });
    yield* db.videoAsset.create({
      data: {
        fileUploadId: id,
        orgId,
        muxAssetId,
        muxUploadId: muxAssetId === null ? null : "upload-1",
        playbackId: "playback-1",
        status: "Ready",
      },
    });
  });

const ownerOf = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.videoAsset.findUniqueOrThrow({
      where: { fileUploadId: id },
      select: { muxAssetId: true, muxUploadId: true },
    }),
  );

describe("deleteVideoResources", () => {
  it.effect(
    "deletes the Mux asset when the video has one",
    Effect.fn("VideoCleanup.test.deletesAsset")(function* () {
      const mux = yield* MuxTest;
      const { deleteVideoResources } = yield* videoCleanupDeleters;

      yield* deleteVideoResources({
        videoAsset: { muxAssetId: "asset-1", muxUploadId: "upload-1" },
      });

      expect(yield* mux.calls).toEqual([
        { operation: "deleteAsset", args: { assetId: "asset-1" } },
      ]);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "cancels the direct upload when no asset exists yet",
    Effect.fn("VideoCleanup.test.cancelsUpload")(function* () {
      const mux = yield* MuxTest;
      const { deleteVideoResources } = yield* videoCleanupDeleters;

      yield* deleteVideoResources({ videoAsset: { muxAssetId: null, muxUploadId: "upload-1" } });

      expect(yield* mux.calls).toEqual([
        { operation: "cancelDirectUpload", args: { uploadId: "upload-1" } },
      ]);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "does nothing for a file without Mux resources",
    Effect.fn("VideoCleanup.test.noResources")(function* () {
      const mux = yield* MuxTest;
      const { deleteVideoResources } = yield* videoCleanupDeleters;

      yield* deleteVideoResources({ videoAsset: null });
      yield* deleteVideoResources({ videoAsset: { muxAssetId: null, muxUploadId: null } });

      expect(yield* mux.calls).toEqual([]);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "treats a resource Mux no longer has as deleted",
    Effect.fn("VideoCleanup.test.notFound")(function* () {
      const mux = yield* MuxTest;
      const { deleteVideoResources } = yield* videoCleanupDeleters;

      yield* mux.failNext("deleteAsset", muxFailure("NotFound"));
      const exit = yield* deleteVideoResources({
        videoAsset: { muxAssetId: "asset-1", muxUploadId: null },
      }).pipe(Effect.exit);

      expect(exit).toStrictEqual(Exit.void);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "surfaces any other Mux failure",
    Effect.fn("VideoCleanup.test.upstream")(function* () {
      const mux = yield* MuxTest;
      const { deleteVideoResources } = yield* videoCleanupDeleters;

      const failure = muxFailure("Upstream");
      yield* mux.failNext("deleteAsset", failure);
      const exit = yield* deleteVideoResources({
        videoAsset: { muxAssetId: "asset-1", muxUploadId: null },
      }).pipe(Effect.exit);

      expect(exit).toStrictEqual(Exit.fail(failure));
    }, Effect.provide(TestLayer)),
  );
});

describe("deleteVideoResources with connected copies", () => {
  it.effect("keeps the asset while another org's copy plays it and hands the copy ownership", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const mux = yield* MuxTest;

      const { deleteVideoResources } = yield* videoCleanupDeleters;

      yield* seedVideo({
        id: "origin-video",
        orgId: REINTERSECT_ORG_ID,
        muxAssetId: "asset-1",
        status: "MarkedForDeletion",
      });
      yield* seedVideo({ id: "peer-copy", orgId: SANDBOX_ORG_ID, muxAssetId: null });
      yield* deleteVideoResources({
        videoAsset: { muxAssetId: "asset-1", muxUploadId: "upload-1" },
      });

      expect(yield* mux.calls).toEqual([]);
      expect(yield* ownerOf("origin-video")).toEqual({ muxAssetId: null, muxUploadId: null });
      expect(yield* ownerOf("peer-copy")).toEqual({ muxAssetId: "asset-1", muxUploadId: null });

      yield* db.videoAsset.deleteMany({ where: { fileUploadId: "origin-video" } });
      yield* deleteVideoResources({ videoAsset: { muxAssetId: "asset-1", muxUploadId: null } });

      expect(yield* mux.calls).toEqual([
        { operation: "deleteAsset", args: { assetId: "asset-1" } },
      ]);
    }).pipe(Effect.provide(SharedLayer)),
  );

  it.effect("deletes the asset when every copy is being deleted too", () =>
    Effect.gen(function* () {
      const mux = yield* MuxTest;
      const { deleteVideoResources } = yield* videoCleanupDeleters;

      yield* seedVideo({ id: "origin-video", orgId: REINTERSECT_ORG_ID, muxAssetId: "asset-1" });
      yield* seedVideo({
        id: "peer-copy",
        orgId: SANDBOX_ORG_ID,
        muxAssetId: null,
        status: "MarkedForDeletion",
      });
      yield* deleteVideoResources({
        videoAsset: { muxAssetId: "asset-1", muxUploadId: "upload-1" },
      });

      expect(yield* mux.calls).toEqual([
        { operation: "deleteAsset", args: { assetId: "asset-1" } },
      ]);
    }).pipe(Effect.provide(SharedLayer)),
  );

  it.effect("never deletes the asset when a copy that does not own it is removed", () =>
    Effect.gen(function* () {
      const mux = yield* MuxTest;
      const { deleteVideoResources } = yield* videoCleanupDeleters;

      yield* seedVideo({ id: "origin-video", orgId: REINTERSECT_ORG_ID, muxAssetId: "asset-1" });
      yield* seedVideo({ id: "peer-copy", orgId: SANDBOX_ORG_ID, muxAssetId: null });
      yield* deleteVideoResources({ videoAsset: { muxAssetId: null, muxUploadId: null } });

      expect(yield* mux.calls).toEqual([]);
      expect(yield* ownerOf("origin-video")).toEqual({
        muxAssetId: "asset-1",
        muxUploadId: "upload-1",
      });
    }).pipe(Effect.provide(SharedLayer)),
  );
});
