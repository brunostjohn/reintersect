import type { ImageProbe } from "@reintersect/effect/services";
import type {
  FileTransformRecord,
  RunTransformImageOptions,
  TransformFileTarget,
  TransformImageCapabilities,
  VariantBucket,
} from "./types";
import {
  attachmentVariantKey,
  isRasterImageMimeType,
  planVariants,
} from "@reintersect/effect/imageVariants";
import { Array, Clock, Effect, Match, Option } from "effect";
import { DERIVATION_MAX_BYTES } from "#assets/deriveAsset";
import { SearchSyncScheduler } from "#services/searchSync";
import { transformEntityImage } from "./entity";
import { logStaleTransformWrite, logTransformSkip, targetAnnotations } from "./log";
import { probeTransformSource, renderVariantLadder } from "./variants";
import { transformWebImage } from "./web";

const ATTACHMENT_VARIANT_BUCKET: VariantBucket = "aphrodite";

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

interface TransformFileSourceOptions extends TransformFileRecordOptions {
  readonly source: Uint8Array;
}

const transformFileSource = Effect.fn("TransformImageJob.transformFileSource")(function* ({
  capabilities,
  file,
  source,
  target,
}: TransformFileSourceOptions) {
  const probed = yield* probeTransformSource(capabilities, source);

  return yield* Option.match(probed, {
    onNone: () =>
      skipFileTransform({ capabilities, reason: "undecodable-image", target }).pipe(
        Effect.as(false),
      ),
    onSome: (probe) =>
      completeFileVariants({ capabilities, file, probe, source, target }).pipe(Effect.as(true)),
  });
});

const readyPosterFrameSource = ({ videoAsset }: FileTransformRecord) =>
  Option.fromNullable(videoAsset).pipe(
    Option.filter(({ status }) => status === "Ready"),
    Option.flatMap(({ durationMs, playbackId }) =>
      Option.map(Option.fromNullable(playbackId), (readyPlaybackId) => ({
        durationMs,
        playbackId: readyPlaybackId,
      })),
    ),
  );

const transformVideoPoster = Effect.fn("TransformImageJob.transformVideoPoster")(function* ({
  capabilities,
  file,
  target,
}: TransformFileRecordOptions) {
  const searchSync = yield* Effect.serviceOption(SearchSyncScheduler);

  const frameSource = readyPosterFrameSource(file);
  if (Option.isNone(frameSource))
    return yield* Effect.logInfo("Skipped a video poster transform", {
      ...targetAnnotations(target),
      reason: "video-not-ready",
    });

  const source = yield* capabilities.readPosterFrame(frameSource.value);
  const completed = yield* transformFileSource({ capabilities, file, source, target });
  if (!completed) return;

  yield* Option.match(searchSync, {
    onNone: () => Effect.void,
    onSome: (scheduler) => scheduler.scheduleAssetSync(file.id),
  });
});

const transformFileRecord = Effect.fn("TransformImageJob.transformFileRecord")(function* ({
  capabilities,
  file,
  target,
}: TransformFileRecordOptions) {
  if (file.status !== "Uploaded") return yield* logTransformSkip(target, "not-uploaded");
  if (file.mimeType.startsWith("video/"))
    return yield* transformVideoPoster({ capabilities, file, target });
  if (!isRasterImageMimeType(file.mimeType))
    return yield* skipFileTransform({ capabilities, reason: "unsupported-mime-type", target });
  if (file.fileSize > DERIVATION_MAX_BYTES)
    return yield* skipFileTransform({ capabilities, reason: "source-too-large", target });

  const source = yield* capabilities.read(file);

  return yield* transformFileSource({ capabilities, file, source, target });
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

export const runTransformImage = Effect.fn("TransformImageJob.core")(function* ({
  target,
  ...capabilities
}: RunTransformImageOptions) {
  yield* Match.value(target).pipe(
    Match.tag("file", (fileTarget) => transformFileUpload(capabilities, fileTarget)),
    Match.tag("emoji", "org", "team", "user", (entityTarget) =>
      transformEntityImage(capabilities, entityTarget),
    ),
    Match.tag("link", "favicon", (webTarget) => transformWebImage(capabilities, webTarget)),
    Match.exhaustive,
  );
});
