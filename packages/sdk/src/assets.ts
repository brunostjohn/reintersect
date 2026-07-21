import type { ReintersectPendingAsset } from "./types";
import { Effect } from "effect";
import { ReintersectSdkUnreadableAssetSourceError, reintersectSdkErrorFields } from "./errors";

const assetError = (
  asset: ReintersectPendingAsset,
  reason: ReintersectSdkUnreadableAssetSourceError["reason"],
) =>
  new ReintersectSdkUnreadableAssetSourceError({
    ...reintersectSdkErrorFields("The asset source cannot be uploaded.", asset.path),
    assetName: asset.name,
    reason,
  });

const makeBlob = Effect.fn("ReintersectAsset.blob")((asset: ReintersectPendingAsset) => {
  if (typeof Blob !== "function") {
    return Effect.fail(assetError(asset, "multipart-unavailable"));
  }
  if (asset.source instanceof Blob) return Effect.succeed(asset.source);

  return Effect.try({
    try: () =>
      new Blob(
        [asset.source instanceof Uint8Array ? Uint8Array.from(asset.source) : asset.source],
        { type: asset.type },
      ),
    catch: () => assetError(asset, "blob-construction"),
  });
});

export const makeAssetFormData = Effect.fn("ReintersectAsset.formData")(function* (
  asset: ReintersectPendingAsset,
) {
  if (typeof FormData !== "function") {
    return yield* Effect.fail(assetError(asset, "multipart-unavailable"));
  }

  const blob = yield* makeBlob(asset);
  return yield* Effect.try({
    try: () => {
      const form = new FormData();
      form.append("file", blob, asset.name);
      form.append("name", asset.name);
      form.append("mimeType", asset.type);
      return form;
    },
    catch: () => assetError(asset, "multipart-construction"),
  });
});
