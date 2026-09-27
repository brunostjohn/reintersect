import type { ImageProbe } from "@reintersect/effect/services";
import type {
  FileTransformRecord,
  TransformFileTarget,
  TransformImageCapabilities,
  VariantBucket,
} from "./types";
import {
  attachmentVariantKey,
  hasRenderedPages,
  isRasterImageMimeType,
  planVariants,
} from "@reintersect/effect/imageVariants";
import { type FilePreviewKind, filePreviewKind } from "@reintersect/effect/types";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Match, Option } from "effect";
import { DERIVATION_MAX_BYTES } from "#assets/limits";
import { renderPdfSourceImage } from "#assets/pdfRender";
import { readIworkPreviewPdf } from "./iworkSource";
import { logStaleTransformWrite, logTransformSkip, targetAnnotations } from "./log";
import { renderLaterPages } from "./pages";
import { probeTransformSource, renderVariantLadder } from "./variants";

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

interface TransformFileSourceOptions {
  readonly capabilities: TransformImageCapabilities;
  readonly file: FileTransformRecord;
  readonly pageCount?: number;
  readonly renderedPages?: ReturnType<typeof renderLaterPages>;
  readonly source: Uint8Array;
  readonly target: TransformFileTarget;
}

interface CompleteFileVariantsOptions extends TransformFileSourceOptions {
  readonly probe: ImageProbe;
}

const completeFileVariants = Effect.fn("TransformImageJob.completeFile")(function* ({
  capabilities,
  file,
  pageCount,
  probe,
  renderedPages,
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

  const renderedPageCount = renderedPages === undefined ? undefined : yield* renderedPages;

  const transformedAt = new Date(yield* Clock.currentTimeMillis);
  const matched = yield* capabilities.database.completeFileTransform({
    fileId: file.id,
    width: probe.width,
    height: probe.height,
    blurhash,
    imageAnimated: probe.animated,
    pageCount,
    renderedPageCount,
    transformedAt,
  });

  yield* Effect.annotateCurrentSpan({ matched });
  yield* logStaleTransformWrite(target, matched);
});

const transformFileSource = Effect.fn("TransformImageJob.transformFileSource")(function* (
  options: TransformFileSourceOptions,
) {
  const { capabilities, source, target } = options;

  const probed = yield* probeTransformSource(capabilities, source);

  return yield* Option.match(probed, {
    onNone: () =>
      skipFileTransform({ capabilities, reason: "undecodable-image", target }).pipe(
        Effect.as(false),
      ),
    onSome: (probe) => completeFileVariants({ ...options, probe }).pipe(Effect.as(true)),
  });
});

interface TransformFileRecordOptions {
  readonly capabilities: TransformImageCapabilities;
  readonly file: FileTransformRecord;
  readonly target: TransformFileTarget;
}

const transformRasterFile = Effect.fn("TransformImageJob.transformRasterFile")(function* ({
  capabilities,
  file,
  target,
}: TransformFileRecordOptions) {
  const source = yield* capabilities.read(file);

  yield* transformFileSource({ capabilities, file, source, target });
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
  const frameSource = readyPosterFrameSource(file);
  if (Option.isNone(frameSource))
    return yield* Effect.logInfo("Skipped a video poster transform", {
      ...targetAnnotations(target),
      reason: "video-not-ready",
    });

  const source = yield* capabilities.readPosterFrame(frameSource.value);
  const completed = yield* transformFileSource({ capabilities, file, source, target });
  if (!completed) return;

  yield* capabilities.scheduleAssetSync(file.id).pipe(
    logAndIgnoreFailure({
      label: "Could not schedule the asset sync after a video poster transform",
      context: { fileId: file.id },
    }),
  );
});

interface TransformPagedFileOptions extends TransformFileRecordOptions {
  readonly kind: FilePreviewKind;
}

const readPagedSource = ({ capabilities, file, kind }: TransformPagedFileOptions) =>
  capabilities
    .read(file)
    .pipe(
      Effect.flatMap((bytes) =>
        kind === "iwork" ? readIworkPreviewPdf(bytes) : Effect.succeed(Option.some(bytes)),
      ),
    );

const transformPagedFile = Effect.fn("TransformImageJob.transformPagedFile")(function* (
  options: TransformPagedFileOptions,
) {
  const { capabilities, file, target } = options;

  const source = yield* readPagedSource(options);
  if (Option.isNone(source))
    return yield* skipFileTransform({ capabilities, reason: "missing-iwork-preview", target });

  const bytes = source.value;
  const rendered = yield* renderPdfSourceImage(bytes).pipe(
    Effect.map(Option.some),
    Effect.catchTag("PdfRenderError", ({ message }) =>
      Effect.logInfo("Rejected an undecodable PDF transform source", {
        message,
        operation: "transform-image",
      }).pipe(Effect.as(Option.none())),
    ),
  );
  if (Option.isNone(rendered))
    return yield* skipFileTransform({ capabilities, reason: "undecodable-pdf", target });

  const { pageCount, png } = rendered.value;
  yield* transformFileSource({
    capabilities,
    file,
    pageCount,
    renderedPages: renderLaterPages({ capabilities, file, pageCount, pdf: bytes }),
    source: png,
    target,
  });
  yield* capabilities.scheduleAssetSync(target.fileUploadId).pipe(
    logAndIgnoreFailure({
      label: "Could not schedule the asset sync after a paged document transform",
      context: { fileId: target.fileUploadId },
    }),
  );
});

const transformFileRecord = Effect.fn("TransformImageJob.transformFileRecord")(function* (
  options: TransformFileRecordOptions,
) {
  const { capabilities, file, target } = options;

  if (file.status !== "Uploaded") return yield* logTransformSkip(target, "not-uploaded");
  if (file.mimeType.startsWith("video/")) return yield* transformVideoPoster(options);
  if (file.fileSize > DERIVATION_MAX_BYTES)
    return yield* skipFileTransform({ capabilities, reason: "source-too-large", target });

  return yield* Match.value(filePreviewKind(file)).pipe(
    Match.when(
      (kind) => kind === "image" && isRasterImageMimeType(file.mimeType),
      () => transformRasterFile(options),
    ),
    Match.when(hasRenderedPages, (kind) => transformPagedFile({ ...options, kind })),
    Match.orElse(() =>
      skipFileTransform({ capabilities, reason: "unsupported-mime-type", target }),
    ),
  );
});

export const transformFileUpload = Effect.fn("TransformImageJob.transformFile")(function* (
  capabilities: TransformImageCapabilities,
  target: TransformFileTarget,
) {
  const loaded = yield* capabilities.database.loadFileUpload(target.fileUploadId);

  return yield* Option.match(loaded, {
    onNone: () => logTransformSkip(target, "missing-file"),
    onSome: (file) => transformFileRecord({ capabilities, file, target }),
  });
});
