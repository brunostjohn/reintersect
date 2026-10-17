import type { EmojiColourMap } from "@reintersect/effect/emojiColours";
import type { ImageProbe } from "@reintersect/effect/services";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import type { TransformEntityTarget, TransformImageCapabilities, VariantBucket } from "./types";
import {
  allEntityVariantKeys,
  type EntityImageContext,
  entityVariantKey,
  planVariants,
  stripKnownCdnPrefixes,
} from "@reintersect/effect/imageVariants";
import { Array, Clock, Effect, Match, Option } from "effect";
import { logStaleTransformWrite, logTransformSkip, targetAnnotations } from "./log";
import { isOwnEntityImageKey } from "./types";
import { probeTransformSource, renderVariantLadder } from "./variants";

const entityImageBucket = (target: TransformEntityTarget) =>
  Match.value(target).pipe(
    Match.withReturnType<VariantBucket>(),
    Match.tag("member-banner", "team", () => "aphrodite"),
    Match.tag("app", "app-stream", "emoji", "org", "user", () => "apollo"),
    Match.exhaustive,
  );

const entityImageContext = (target: TransformEntityTarget) =>
  Match.value(target).pipe(
    Match.withReturnType<EntityImageContext>(),
    Match.tag("member-banner", "team", () => "banner"),
    Match.tag("app", "app-stream", "org", "user", () => "avatar"),
    Match.tag("emoji", () => "emoji"),
    Match.exhaustive,
  );

interface EntityImageSource {
  readonly capabilities: TransformImageCapabilities;
  readonly image: string;
  readonly key: string;
  readonly target: TransformEntityTarget;
}

interface EmojiCaptionSource {
  readonly capabilities: TransformImageCapabilities;
  readonly image: string;
  readonly target: Extract<TransformEntityTarget, { readonly _tag: "emoji" }>;
}

const deletePreviousLadder = Effect.fn("TransformImageJob.deletePreviousLadder")(function* ({
  capabilities,
  key,
  target,
}: EntityImageSource) {
  const previousKey = Option.fromNullable(target.previousImageKey).pipe(
    Option.flatMap((previous) => stripKnownCdnPrefixes(previous, capabilities.cdnPrefixes)),
    Option.filter((previous) => previous !== key && isOwnEntityImageKey(target, previous)),
  );
  if (Option.isNone(previousKey)) return;

  yield* capabilities
    .deleteKeys({
      bucket: entityImageBucket(target),
      keys: allEntityVariantKeys(previousKey.value, entityImageContext(target)),
    })
    .pipe(
      Effect.catchTag("S3Error", ({ cause }) =>
        Effect.logWarning("Could not delete a replaced image variant ladder", {
          ...targetAnnotations(target),
          cause: cause._tag,
        }),
      ),
    );
});

const scheduleEmojiCaption = ({ capabilities, image, target }: EmojiCaptionSource) => {
  const logEnqueueFailure = ({ _tag }: AddJobError | GetQueueError) =>
    Effect.logWarning("Could not schedule a custom emoji caption", {
      ...targetAnnotations(target),
      cause: _tag,
    });

  return capabilities
    .scheduleEmojiCaption({ id: target.id, image })
    .pipe(Effect.catchTags({ AddJobError: logEnqueueFailure, GetQueueError: logEnqueueFailure }));
};

interface StampRenderedEntityOptions {
  readonly entity: EntityImageSource;
  readonly probe: ImageProbe;
  readonly source: Uint8Array;
  readonly transformedAt: Date;
}

const stampRenderedEntity = Effect.fn("TransformImageJob.stampEntity")(function* ({
  entity: { capabilities, image, target },
  probe,
  source,
  transformedAt,
}: StampRenderedEntityOptions) {
  const { database } = capabilities;

  return yield* Match.value(target).pipe(
    Match.tag("emoji", (emojiTarget) =>
      capabilities.colourMap(source).pipe(
        Effect.catchTag("ImageTransformError", ({ cause }) =>
          Effect.logWarning("Could not derive custom emoji colours", {
            ...targetAnnotations(target),
            cause: cause._tag,
          }).pipe(Effect.as(Option.none<EmojiColourMap>())),
        ),
        Effect.flatMap((colourMap) =>
          database.stampCustomEmojiImage({
            id: emojiTarget.id,
            expectedImage: image,
            transformedAt,
            imageAnimated: probe.animated,
            colourMap,
          }),
        ),
        Effect.tap((matched) =>
          scheduleEmojiCaption({ capabilities, image, target: emojiTarget }).pipe(
            Effect.when(() => matched > 0),
          ),
        ),
      ),
    ),
    Match.tag("app", "app-stream", "member-banner", "org", "team", "user", (stampedTarget) =>
      database.stampEntityImage({ expectedImage: image, target: stampedTarget, transformedAt }),
    ),
    Match.exhaustive,
  );
});

const renderEntityImage = Effect.fn("TransformImageJob.renderEntity")(function* (
  entity: EntityImageSource,
) {
  const { capabilities, key, target } = entity;
  const bucket = entityImageBucket(target);

  const source = yield* capabilities.read({ bucket, objectUrl: key });
  const probed = yield* probeTransformSource(capabilities, source);
  if (Option.isNone(probed)) return yield* logTransformSkip(target, "undecodable-image");

  const probe = probed.value;
  const plan = planVariants({
    context: entityImageContext(target),
    source: { width: probe.width, animated: probe.animated },
  });
  yield* renderVariantLadder({
    bucket,
    capabilities,
    source,
    variants: Array.map(plan, (planned) => ({
      planned,
      key: entityVariantKey({ originalKey: key, width: planned.width, format: planned.format }),
    })),
  });

  const transformedAt = new Date(yield* Clock.currentTimeMillis);
  const matched = yield* stampRenderedEntity({ entity, probe, source, transformedAt });

  yield* Effect.annotateCurrentSpan({ matched });
  yield* logStaleTransformWrite(target, matched);
  yield* deletePreviousLadder(entity);
});

export const transformEntityImage = Effect.fn("TransformImageJob.transformEntity")(function* (
  capabilities: TransformImageCapabilities,
  target: TransformEntityTarget,
) {
  const stored = yield* capabilities.database.loadEntityImage(target);
  if (Option.isNone(stored)) return yield* logTransformSkip(target, "missing-entity-image");

  const key = stripKnownCdnPrefixes(stored.value, capabilities.cdnPrefixes);
  if (Option.isNone(key)) return yield* logTransformSkip(target, "external-image-url");

  yield* renderEntityImage({ capabilities, image: stored.value, key: key.value, target });
});
