import type { MuxAsset } from "#services/mux/index";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { MuxTest, MuxTestLayer } from "#testFixtures/mux";
import { resolveVideoFileUploadId } from "./resolve";
import { makeVideoTestDatabase } from "./testDatabase";

const MUX_ASSET: MuxAsset = {
  id: "asset-remote",
  status: "preparing",
  passthrough: "file_remote",
  uploadId: null,
  signedPlaybackId: null,
  durationMs: null,
  aspectRatio: null,
  resolutionTier: null,
  errorType: null,
  tracks: [],
  staticRenditionStatus: "pending",
};

const withDatabase = () => {
  const database = makeVideoTestDatabase();

  return { database, layer: Layer.merge(database.layer, MuxTestLayer) };
};

describe("resolveVideoFileUploadId", () => {
  it.effect("prefers a passthrough that names a stored row", () => {
    const { database, layer } = withDatabase();

    return Effect.gen(function* () {
      yield* database.seed({ fileUploadId: "file_1", video: { muxAssetId: "asset-1" } });
      yield* database.seed({ fileUploadId: "file_2", video: { muxAssetId: "asset-2" } });

      const resolved = yield* resolveVideoFileUploadId({
        passthrough: "file_1",
        muxAssetId: "asset-2",
        muxUploadId: null,
      });

      expect(resolved).toEqual(Option.some("file_1"));
    }).pipe(Effect.provide(layer));
  });

  it.effect("falls back to the asset id, then the upload id", () => {
    const { database, layer } = withDatabase();

    return Effect.gen(function* () {
      yield* database.seed({ fileUploadId: "file_1", video: { muxAssetId: "asset-1" } });
      yield* database.seed({ fileUploadId: "file_2", video: { muxUploadId: "upload-2" } });

      const byAsset = yield* resolveVideoFileUploadId({
        passthrough: "file_other_stack",
        muxAssetId: "asset-1",
        muxUploadId: "upload-2",
      });
      const byUpload = yield* resolveVideoFileUploadId({
        passthrough: null,
        muxAssetId: null,
        muxUploadId: "upload-2",
      });

      expect(byAsset).toEqual(Option.some("file_1"));
      expect(byUpload).toEqual(Option.some("file_2"));
    }).pipe(Effect.provide(layer));
  });

  it.effect("asks Mux for the passthrough when only an unknown asset id is known", () => {
    const { database, layer } = withDatabase();

    return Effect.gen(function* () {
      const mux = yield* MuxTest;

      yield* database.seed({ fileUploadId: "file_remote" });
      yield* mux.setAsset(MUX_ASSET);

      const resolved = yield* resolveVideoFileUploadId({
        passthrough: null,
        muxAssetId: "asset-remote",
        muxUploadId: null,
      });

      expect(resolved).toEqual(Option.some("file_remote"));
      expect(yield* mux.calls).toEqual([
        { operation: "retrieveAsset", args: { assetId: "asset-remote" } },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("resolves nothing when Mux has no asset or names another stack's row", () => {
    const { layer } = withDatabase();

    return Effect.gen(function* () {
      const mux = yield* MuxTest;

      yield* mux.setAsset(MUX_ASSET);

      const missing = yield* resolveVideoFileUploadId({
        passthrough: null,
        muxAssetId: "asset-gone",
        muxUploadId: null,
      });
      const foreign = yield* resolveVideoFileUploadId({
        passthrough: null,
        muxAssetId: "asset-remote",
        muxUploadId: null,
      });
      const uncorrelated = yield* resolveVideoFileUploadId({
        passthrough: null,
        muxAssetId: null,
        muxUploadId: "upload-unknown",
      });

      expect(missing).toEqual(Option.none());
      expect(foreign).toEqual(Option.none());
      expect(uncorrelated).toEqual(Option.none());
    }).pipe(Effect.provide(layer));
  });
});
