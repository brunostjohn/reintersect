import type { ImageProbe } from "@reintersect/effect/services";
import type {
  FileTransformRecord,
  RunTransformImageOptions,
  TransformEntityTarget,
  TransformFileTarget,
  TransformImageCapabilities,
  TransformTarget,
  VariantBucket,
} from "./types";
import {
  allEntityVariantKeys,
  attachmentVariantKey,
  type EntityImageContext,
  entityVariantKey,
  isRasterImageMimeType,
  planVariants,
  stripKnownCdnPrefixes,
} from "@reintersect/effect/imageVariants";
import { Array, Clock, Effect, Match, Option } from "effect";
import { DERIVATION_MAX_BYTES } from "#assets/deriveAsset";
import { isOwnEntityImageKey, transformTargetId } from "./types";
import { probeTransformSource, renderVariantLadder } from "./variants";

const ATTACHMENT_VARIANT_BUCKET: VariantBucket = "aphrodite";

const targetAnnotations = (target: TransformTarget) => ({
  operation: "transform-image",
  targetId: transformTargetId(target),
  targetKind: target._tag,
});

const logTransformSkip = (target: TransformTarget, reason: string) =>
  Effect.logInfo("Skipped an image transform", { ...targetAnnotations(target), reason });

const logStaleTransformWrite = (target: TransformTarget, matched: number) =>
  Effect.logInfo("Discarded a stale image transform write", targetAnnotations(target)).pipe(
    Effect.when(() => matched === 0),
  );

interface SkipFileTransformOptions {
  readonly capabilities: TransformImageCapabilities;
  readonly reason: string;
  readonly target: TransformFileTarget;
}

const skipFileTransform = Effect.fn("TransformImageJob.skipFile")(function* ({
  capabilities,
  reason,
  target,
}: SkipFileTransformOptions) {
  yield* logTransformSkip(target, reason);
  yield* capabilities.database.skipFileTransform(target.fileUploadId);
});

interface CompleteFileVariantsOptions {
  readonly capabilities: TransformImageCapabilities;
  readonly file: FileTransformRecord;
  readonly probe: ImageProbe;
  readonly source: Uint8Array;
  readonly target: TransformFileTarget;
}

const completeFileVariants = Effect.fn("TransformImageJob.completeFile")(function* ({
  capabilities,
  file,
  probe,
  source,
  target,
}: CompleteFileVariantsOptions) {
  const blurhash = yield* capabilities.encodeBlurhash(source);

  const plan = planVariants({
    context: "attachment",
    source: { width: probe.width, animated: probe.animated },
  });
  yield* renderVariantLadder({
    bucket: ATTACHMENT_VARIANT_BUCKET,
    capabilities,
    source,
    variants: Array.map(plan, (planned) => ({
      planned,
      key: attachmentVariantKey({
        orgId: file.member.organizationId,
        fileUploadId: file.id,
        width: planned.width,
        format: planned.format,
      }),
    })),
  });

  const transformedAt = new Date(yield* Clock.currentTimeMillis);
  const matched = yield* capabilities.database.completeFileTransform({
    fileId: file.id,
    width: probe.width,
    height: probe.height,
    blurhash,
    imageAnimated: probe.animated,
    transformedAt,
  });

  yield* Effect.annotateCurrentSpan({ matched });
  yield* logStaleTransformWrite(target, matched);
});

interface TransformFileRecordOptions {
  readonly capabilities: TransformImageCapabilities;
  readonly file: FileTransformRecord;
  readonly target: TransformFileTarget;
}

const transformFileRecord = Effect.fn("TransformImageJob.transformFileRecord")(function* ({
  capabilities,
  file,
  target,
}: TransformFileRecordOptions) {
  if (file.status !== "Uploaded") return yield* logTransformSkip(target, "not-uploaded");
  if (!isRasterImageMimeType(file.mimeType))
    return yield* skipFileTransform({ capabilities, reason: "unsupported-mime-type", target });
  if (file.fileSize > DERIVATION_MAX_BYTES)
    return yield* skipFileTransform({ capabilities, reason: "source-too-large", target });

  const source = yield* capabilities.read(file);
  const probed = yield* probeTransformSource(capabilities, source);

  return yield* Option.match(probed, {
    onNone: () => skipFileTransform({ capabilities, reason: "undecodable-image", target }),
    onSome: (probe) => completeFileVariants({ capabilities, file, probe, source, target }),
  });
});

const transformFileUpload = Effect.fn("TransformImageJob.transformFile")(function* (
  capabilities: TransformImageCapabilities,
  target: TransformFileTarget,
) {
  const loaded = yield* capabilities.database.loadFileUpload(target.fileUploadId);

  return yield* Option.match(loaded, {
    onNone: () => logTransformSkip(target, "missing-file"),
    onSome: (file) => transformFileRecord({ capabilities, file, target }),
  });
});

const entityImageBucket = (target: TransformEntityTarget) =>
  Match.value(target).pipe(
    Match.withReturnType<VariantBucket>(),
    Match.tag("team", () => "aphrodite"),
    Match.tag("org", "user", () => "apollo"),
    Match.exhaustive,
  );

const entityImageContext = (target: TransformEntityTarget) =>
  Match.value(target).pipe(
    Match.withReturnType<EntityImageContext>(),
    Match.tag("team", () => "banner"),
    Match.tag("org", "user", () => "avatar"),
    Match.exhaustive,
  );

interface EntityImageSource {
  readonly capabilities: TransformImageCapabilities;
  readonly image: string;
  readonly key: string;
  readonly target: TransformEntityTarget;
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

const renderEntityImage = Effect.fn("TransformImageJob.renderEntity")(function* (
  entity: EntityImageSource,
) {
  const { capabilities, image, key, target } = entity;
  const bucket = entityImageBucket(target);

  const source = yield* capabilities.read({ bucket, objectUrl: key });
  const probed = yield* probeTransformSource(capabilities, source);
  if (Option.isNone(probed)) return yield* logTransformSkip(target, "undecodable-image");

  yield* renderVariantLadder({
    bucket,
    capabilities,
    source,
    variants: Array.map(planVariants({ context: entityImageContext(target) }), (planned) => ({
      planned,
      key: entityVariantKey({ originalKey: key, width: planned.width, format: planned.format }),
    })),
  });

  const transformedAt = new Date(yield* Clock.currentTimeMillis);
  const matched = yield* capabilities.database.stampEntityImage({
    expectedImage: image,
    target,
    transformedAt,
  });

  yield* Effect.annotateCurrentSpan({ matched });
  yield* logStaleTransformWrite(target, matched);
  yield* deletePreviousLadder(entity);
});

const transformEntityImage = Effect.fn("TransformImageJob.transformEntity")(function* (
  capabilities: TransformImageCapabilities,
  target: TransformEntityTarget,
) {
  const stored = yield* capabilities.database.loadEntityImage(target);
  if (Option.isNone(stored)) return yield* logTransformSkip(target, "missing-entity-image");

  const key = stripKnownCdnPrefixes(stored.value, capabilities.cdnPrefixes);
  if (Option.isNone(key)) return yield* logTransformSkip(target, "external-image-url");

  yield* renderEntityImage({ capabilities, image: stored.value, key: key.value, target });
});

export const runTransformImage = Effect.fn("TransformImageJob.core")(function* ({
  target,
  ...capabilities
}: RunTransformImageOptions) {
  yield* Match.value(target).pipe(
    Match.tag("file", (fileTarget) => transformFileUpload(capabilities, fileTarget)),
    Match.tag("org", "team", "user", (entityTarget) =>
      transformEntityImage(capabilities, entityTarget),
    ),
    Match.exhaustive,
  );
});
