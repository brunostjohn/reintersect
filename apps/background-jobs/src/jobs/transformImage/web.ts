import type { TransformImageCapabilities, TransformWebTarget, VariantBucket } from "./types";
import {
  allLinkVariantKeys,
  entityVariantKey,
  FAVICON_IMAGE_WIDTHS,
  planVariants,
} from "@reintersect/effect/imageVariants";
import { Array, Clock, Effect, Match, Option } from "effect";
import { logStaleTransformWrite, logTransformSkip, targetAnnotations } from "./log";
import { isOwnWebImageKey } from "./types";
import { probeTransformSource, renderVariantLadder } from "./variants";

const WEB_IMAGE_BUCKET: VariantBucket = "aphrodite";

const WEB_IMAGE_MAX_PIXELS = 40_000_000;

interface WebImageSource {
  readonly capabilities: TransformImageCapabilities;
  readonly key: string;
  readonly target: TransformWebTarget;
}

const previousWebLadderKeys = (target: TransformWebTarget) =>
  Match.value(target).pipe(
    Match.tag("link", ({ previousImageKey, previousImageWidth }) =>
      Option.all([
        Option.fromNullable(previousImageKey),
        Option.fromNullable(previousImageWidth),
      ]).pipe(
        Option.map(([previousKey, previousWidth]) => ({
          previousKey,
          keys: allLinkVariantKeys(previousKey, previousWidth),
        })),
      ),
    ),
    Match.tag("favicon", ({ previousImageKey }) =>
      Option.fromNullable(previousImageKey).pipe(
        Option.map((previousKey) => ({
          previousKey,
          keys: Array.map(FAVICON_IMAGE_WIDTHS, (width) =>
            entityVariantKey({ originalKey: previousKey, width, format: "webp" }),
          ),
        })),
      ),
    ),
    Match.exhaustive,
  );

const deletePreviousWebLadder = Effect.fn("TransformImageJob.deletePreviousWebLadder")(function* ({
  capabilities,
  key,
  target,
}: WebImageSource) {
  const previous = previousWebLadderKeys(target).pipe(
    Option.filter(
      ({ previousKey }) => previousKey !== key && isOwnWebImageKey(target, previousKey),
    ),
  );
  if (Option.isNone(previous)) return;

  yield* capabilities.deleteKeys({ bucket: WEB_IMAGE_BUCKET, keys: previous.value.keys }).pipe(
    Effect.catchTag("S3Error", ({ cause }) =>
      Effect.logWarning("Could not delete a replaced image variant ladder", {
        ...targetAnnotations(target),
        cause: cause._tag,
      }),
    ),
  );
});

const renderWebImage = Effect.fn("TransformImageJob.renderWeb")(function* (web: WebImageSource) {
  const { capabilities, key, target } = web;

  const source = yield* capabilities.read({ bucket: WEB_IMAGE_BUCKET, objectUrl: key });
  const probed = yield* probeTransformSource(capabilities, source);
  if (Option.isNone(probed)) return yield* logTransformSkip(target, "undecodable-image");

  const { animated, height, width } = probed.value;
  if (width * height > WEB_IMAGE_MAX_PIXELS)
    return yield* logTransformSkip(target, "source-too-large");

  yield* renderVariantLadder({
    bucket: WEB_IMAGE_BUCKET,
    capabilities,
    source,
    variants: Array.map(
      planVariants({ context: target._tag, source: { width, animated } }),
      (planned) => ({
        planned,
        key: entityVariantKey({ originalKey: key, width: planned.width, format: planned.format }),
      }),
    ),
  });

  const transformedAt = new Date(yield* Clock.currentTimeMillis);
  const matched = yield* capabilities.database.stampWebImage({
    expectedKey: key,
    target,
    transformedAt,
  });

  yield* Effect.annotateCurrentSpan({ matched });
  yield* logStaleTransformWrite(target, matched);
  yield* deletePreviousWebLadder(web);
});

export const transformWebImage = Effect.fn("TransformImageJob.transformWeb")(function* (
  capabilities: TransformImageCapabilities,
  target: TransformWebTarget,
) {
  const stored = yield* capabilities.database.loadWebImage(target);

  return yield* Option.match(stored, {
    onNone: () => logTransformSkip(target, "missing-web-image"),
    onSome: ({ key }) => renderWebImage({ capabilities, key, target }),
  });
});
