import { PrismaService } from "@reintersect/database";
import {
  isRetryableMuxError,
  MUX_READ_RETRY,
  Mux,
  type MuxDirectUpload,
} from "@reintersect/effect/services";
import {
  captureVideoOutcome,
  markUploadAssetCreated,
  markUploadFailed,
  VIDEO_STALE_AFTER,
  VIDEO_UPLOAD_TIMEOUT,
  type VideoUploadFailure,
} from "@reintersect/effect/videos";
import { Duration, Effect, Match, Option } from "effect";

export interface FindStuckUploadsOptions {
  readonly nowMs: number;
  readonly take: number;
}

export const findStuckUploads = Effect.fn("videos.reconcile.findStuckUploads")(function* ({
  nowMs,
  take,
}: FindStuckUploadsOptions) {
  const db = yield* PrismaService;

  return yield* db.videoAsset.findMany({
    where: {
      status: "Uploading",
      muxUploadId: { not: null },
      updatedAt: { lt: new Date(nowMs - Duration.toMillis(VIDEO_STALE_AFTER)) },
    },
    select: { fileUploadId: true, muxUploadId: true, createdAt: true },
    orderBy: { updatedAt: "asc" },
    take,
  });
});

export type StuckUpload = Effect.Effect.Success<ReturnType<typeof findStuckUploads>>[number];

interface FailUploadOptions {
  readonly upload: StuckUpload;
  readonly reason: VideoUploadFailure;
}

const failUpload = Effect.fn("videos.reconcile.failUpload")(function* ({
  upload,
  reason,
}: FailUploadOptions) {
  const outcome = yield* markUploadFailed({ fileUploadId: upload.fileUploadId, reason });

  yield* Effect.when(
    captureVideoOutcome(outcome, { stage: "upload" }),
    () => reason !== "Cancelled",
  );
});

export interface ReconcileUploadOptions {
  readonly upload: StuckUpload;
  readonly nowMs: number;
}

export const reconcileUpload = Effect.fn("videos.reconcile.upload")(function* ({
  upload,
  nowMs,
}: ReconcileUploadOptions) {
  const mux = yield* Mux;

  const { fileUploadId } = upload;
  const muxUploadId = yield* Option.fromNullable(upload.muxUploadId);

  yield* Effect.annotateCurrentSpan("file_upload.id", fileUploadId);
  const retrieved = yield* mux.retrieveDirectUpload(muxUploadId).pipe(
    Effect.retry({ schedule: MUX_READ_RETRY, while: isRetryableMuxError }),
    Effect.asSome,
    Effect.catchTag("MuxError", (error) =>
      Effect.if(!error.retryable && error.reason === "NotFound", {
        onTrue: () =>
          markUploadFailed({ fileUploadId, reason: "Errored" }).pipe(
            Effect.as(Option.none<MuxDirectUpload>()),
          ),
        onFalse: () => Effect.fail(error),
      }),
    ),
  );

  if (Option.isNone(retrieved)) return;

  const direct = retrieved.value;
  const timedOut = upload.createdAt.getTime() < nowMs - Duration.toMillis(VIDEO_UPLOAD_TIMEOUT);

  yield* Effect.annotateCurrentSpan("video.upload_status", direct.status);
  yield* Match.value(direct.status).pipe(
    Match.when("asset_created", () =>
      Option.match(Option.fromNullable(direct.assetId), {
        onNone: () => Effect.void,
        onSome: (muxAssetId) => markUploadAssetCreated({ fileUploadId, muxAssetId }),
      }),
    ),
    Match.when("errored", () => failUpload({ upload, reason: "Errored" })),
    Match.when("cancelled", () => failUpload({ upload, reason: "Cancelled" })),
    Match.when("timed_out", () => failUpload({ upload, reason: "TimedOut" })),
    Match.when("waiting", () =>
      Effect.when(failUpload({ upload, reason: "TimedOut" }), () => timedOut),
    ),
    Match.exhaustive,
  );
});
