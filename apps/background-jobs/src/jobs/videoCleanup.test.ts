import { describe, expect, it } from "@effect/vitest";
import { MuxError } from "@reintersect/effect/services";
import { MuxTest, MuxTestLayer } from "@reintersect/effect/test";
import { Effect, Exit } from "effect";
import { videoCleanupDeleters } from "./videoCleanup";

const muxFailure = (reason: MuxError["reason"]) =>
  new MuxError({ operation: "deleteAsset", reason, retryable: false, message: "Mux failed" });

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
    }, Effect.provide(MuxTestLayer)),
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
    }, Effect.provide(MuxTestLayer)),
  );

  it.effect(
    "does nothing for a file without Mux resources",
    Effect.fn("VideoCleanup.test.noResources")(function* () {
      const mux = yield* MuxTest;
      const { deleteVideoResources } = yield* videoCleanupDeleters;

      yield* deleteVideoResources({ videoAsset: null });
      yield* deleteVideoResources({ videoAsset: { muxAssetId: null, muxUploadId: null } });

      expect(yield* mux.calls).toEqual([]);
    }, Effect.provide(MuxTestLayer)),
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
    }, Effect.provide(MuxTestLayer)),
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
    }, Effect.provide(MuxTestLayer)),
  );
});
