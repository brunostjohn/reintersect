import type { AccessibleAsset } from "./accessibleAsset";
import { isRasterImageMimeType } from "@reintersect/effect/imageVariants";
import { Array, Effect, Option } from "effect";
import { loadAccessibleAsset } from "./accessibleAsset";
import { readModelInputImage } from "./modelInputImage";

export interface ModelImage {
  readonly assetId: string;
  readonly fileName: string;
  readonly bytes: Uint8Array;
  readonly mediaType: string;
}

const leftOut = <A>(assetId: string, reason: string) =>
  Effect.logWarning("Left an image out of the model input", { assetId, reason }).pipe(
    Effect.as(Option.none<A>()),
  );

const rasterAsset = (assetId: string) =>
  loadAccessibleAsset(assetId).pipe(
    Effect.map((asset) =>
      Option.liftPredicate(asset, ({ mimeType }) => isRasterImageMimeType(mimeType)),
    ),
    Effect.catchTags({
      AssetNotFoundError: ({ _tag }) => leftOut<AccessibleAsset>(assetId, _tag),
      ToolExecutionFailedError: ({ _tag }) => leftOut<AccessibleAsset>(assetId, _tag),
    }),
  );

const modelImage = (asset: AccessibleAsset) =>
  readModelInputImage({ orgId: asset.member.organizationId, file: asset }).pipe(
    Effect.map(({ bytes, mediaType }) =>
      Option.some<ModelImage>({ assetId: asset.id, fileName: asset.fileName, bytes, mediaType }),
    ),
    Effect.catchTag("S3Error", ({ _tag }) => leftOut<ModelImage>(asset.id, _tag)),
  );

interface LoadModelImagesOptions {
  readonly assetIds: ReadonlyArray<string>;
  readonly limit: number;
}

export const loadModelImages = Effect.fn("assets.loadModelImages")(function* ({
  assetIds,
  limit,
}: LoadModelImagesOptions) {
  const candidates = Array.dedupe(assetIds);
  const picked = yield* Effect.reduce(
    Array.chunksOf(candidates, limit),
    Array.empty<AccessibleAsset>(),
    (found, chunk) =>
      Effect.if(found.length >= limit, {
        onTrue: () => Effect.succeed(found),
        onFalse: () =>
          Effect.forEach(chunk, rasterAsset, { concurrency: "unbounded" }).pipe(
            Effect.map((assets) => Array.appendAll(found, Array.getSomes(assets))),
          ),
      }),
  );
  const images = yield* Effect.forEach(Array.take(picked, limit), modelImage, {
    concurrency: "unbounded",
  });
  const loaded = Array.getSomes(images);

  yield* Effect.annotateCurrentSpan({
    "model_images.candidates": candidates.length,
    "model_images.loaded": loaded.length,
  });

  return loaded;
});
