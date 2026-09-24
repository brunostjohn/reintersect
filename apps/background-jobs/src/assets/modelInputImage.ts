import type { FileUpload } from "@reintersect/database";
import {
  attachmentVariantKey,
  isRasterImageMimeType,
  LADDER_REVISION,
  MODEL_INPUT_MAX_WIDTH,
  modelInputWidth,
} from "@reintersect/effect/imageVariants";
import { S3Service } from "@reintersect/effect/services";
import { Effect, Option, Schema } from "effect";
import { DERIVATION_MAX_BYTES } from "#assets/deriveAsset";
import { readUploadBytes } from "#assets/readUploadBytes";
import { loadSharp } from "#assets/runtimeCheck";

export type ModelInputFile = Pick<
  FileUpload,
  | "id"
  | "bucket"
  | "objectUrl"
  | "mimeType"
  | "fileSize"
  | "width"
  | "transformStatus"
  | "transformRevision"
>;

export const MODEL_INPUT_MEDIA_TYPE = "image/jpeg";

const MODEL_INPUT_JPEG_QUALITY = 80;

const MODEL_INPUT_PIXEL_LIMIT = 50_000_000;

class ModelInputEncodeError extends Schema.TaggedError<ModelInputEncodeError>()(
  "ModelInputEncodeError",
  {},
) {}

interface ReadModelInputImageOptions {
  readonly orgId: string;
  readonly file: ModelInputFile;
}

const modelInputRungKey = ({ orgId, file }: ReadModelInputImageOptions) =>
  Option.fromNullable(file.width).pipe(
    Option.filter(
      () =>
        file.transformStatus === "Completed" &&
        file.transformRevision === LADDER_REVISION &&
        isRasterImageMimeType(file.mimeType),
    ),
    Option.map((width) =>
      attachmentVariantKey({
        orgId,
        fileUploadId: file.id,
        width: modelInputWidth(width),
        format: "jpeg",
      }),
    ),
  );

const readModelInputRung = Effect.fn("assets.readModelInputRung")(function* (
  options: ReadModelInputImageOptions,
) {
  const s3 = yield* S3Service;

  return yield* Effect.transposeMapOption(modelInputRungKey(options), (key) =>
    s3.readFile({ bucket: "aphrodite", key }).pipe(
      Effect.map(Option.some),
      Effect.catchIf(
        (error) => error.cause._tag === "MissingObjectCause",
        () =>
          Effect.logWarning("Model input rung is missing, downscaling inline", {
            fileUploadId: options.file.id,
          }).pipe(Effect.as(Option.none<Uint8Array>())),
      ),
    ),
  ).pipe(Effect.map(Option.flatten));
});

const downscaleModelInput = Effect.fn("assets.downscaleModelInput")(function* (bytes: Uint8Array) {
  const sharp = yield* loadSharp;

  const data = yield* Effect.tryPromise({
    try: () =>
      sharp(bytes, { limitInputPixels: MODEL_INPUT_PIXEL_LIMIT })
        .autoOrient()
        .resize({ width: MODEL_INPUT_MAX_WIDTH, withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: MODEL_INPUT_JPEG_QUALITY })
        .toBuffer(),
    catch: () => new ModelInputEncodeError(),
  });

  return new Uint8Array(data);
});

export const readModelInputImage = Effect.fn("assets.readModelInputImage")(function* (
  options: ReadModelInputImageOptions,
) {
  const { file } = options;

  yield* Effect.annotateCurrentSpan({
    "asset.id": file.id,
    "asset.mime_type": file.mimeType,
    "asset.bytes": file.fileSize,
    "asset.transform_status": file.transformStatus ?? "none",
  });
  const rung = yield* readModelInputRung(options);
  if (Option.isSome(rung)) {
    yield* Effect.annotateCurrentSpan({ "asset.model_input.source": "rung" });

    return { bytes: rung.value, mediaType: MODEL_INPUT_MEDIA_TYPE };
  }

  const bytes = yield* readUploadBytes(file);
  const original = { bytes, mediaType: file.mimeType };
  const downscalable =
    isRasterImageMimeType(file.mimeType) && file.fileSize <= DERIVATION_MAX_BYTES;
  if (!downscalable) {
    yield* Effect.annotateCurrentSpan({ "asset.model_input.source": "original" });

    return original;
  }

  const keepOriginal = (reason: string) =>
    Effect.logWarning("Model input image could not be downscaled, sending the original", {
      fileUploadId: file.id,
      reason,
    }).pipe(
      Effect.zipRight(Effect.annotateCurrentSpan({ "asset.model_input.source": "original" })),
      Effect.as(original),
    );

  return yield* downscaleModelInput(bytes).pipe(
    Effect.tap((downscaled) =>
      Effect.annotateCurrentSpan({
        "asset.model_input.source": "inline",
        "asset.model_input.bytes": downscaled.byteLength,
      }),
    ),
    Effect.map((downscaled) => ({ bytes: downscaled, mediaType: MODEL_INPUT_MEDIA_TYPE })),
    Effect.catchTags({
      AssetRuntimeUnavailableError: () => keepOriginal("runtime-unavailable"),
      ModelInputEncodeError: () => keepOriginal("encode-failed"),
    }),
  );
});
