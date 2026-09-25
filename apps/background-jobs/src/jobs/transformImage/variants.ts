import type {
  KeyedVariant,
  RenderVariantLadderOptions,
  TransformImageCapabilities,
  VariantBucket,
} from "./types";
import { VARIANT_CACHE_CONTROL } from "@reintersect/effect/imageVariants";
import { Effect, Option } from "effect";

export const probeTransformSource = (
  capabilities: TransformImageCapabilities,
  source: Uint8Array,
) =>
  capabilities.probe(source).pipe(
    Effect.map(Option.some),
    Effect.catchIf(
      ({ cause }) => cause._tag !== "ImageRuntimeUnavailableCause",
      ({ cause }) =>
        Effect.logInfo("Rejected an undecodable image transform source", {
          cause: cause._tag,
          operation: "transform-image",
        }).pipe(Effect.as(Option.none())),
    ),
  );

interface RenderAndUploadOptions {
  readonly bucket: VariantBucket;
  readonly capabilities: TransformImageCapabilities;
  readonly source: Uint8Array;
  readonly variant: KeyedVariant;
}

const renderAndUpload = Effect.fn("TransformImageJob.renderAndUpload")(function* ({
  bucket,
  capabilities,
  source,
  variant: { key, planned },
}: RenderAndUploadOptions) {
  yield* Effect.annotateCurrentSpan({
    "variant.format": planned.format,
    "variant.width": planned.width,
  });

  const rendered = yield* capabilities.render({
    animated: planned.animated,
    fit: planned.fit,
    format: planned.format,
    source,
    width: planned.width,
  });

  yield* capabilities.upload({
    bucket,
    cacheControl: VARIANT_CACHE_CONTROL,
    contentLength: rendered.byteLength,
    contentType: rendered.contentType,
    file: rendered.data,
    key,
  });
});

export const renderVariantLadder = Effect.fn("TransformImageJob.renderLadder")(function* ({
  bucket,
  capabilities,
  source,
  variants,
}: RenderVariantLadderOptions) {
  yield* Effect.annotateCurrentSpan({ variants: variants.length });

  yield* Effect.forEach(
    variants,
    (variant) => renderAndUpload({ bucket, capabilities, source, variant }),
    { concurrency: 1, discard: true },
  );
});
