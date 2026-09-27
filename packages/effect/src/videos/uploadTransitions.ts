import type { VideoFailureReason, VideoUploadFailure } from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { erroredOutcome, unchangedOutcome } from "./outcome";

const UPLOAD_FAILURE_MESSAGES = {
  Errored: "This upload failed",
  Cancelled: "This upload was cancelled",
  TimedOut: "This upload timed out",
} as const satisfies Record<VideoUploadFailure, string>;

const UPLOAD_FAILURE_REASONS = {
  Errored: "provider",
  Cancelled: "provider",
  TimedOut: "timed_out",
} as const satisfies Record<VideoUploadFailure, VideoFailureReason>;

const REMOVED_MESSAGE = "This video was removed";

export interface MarkUploadAssetCreatedOptions {
  readonly fileUploadId: string;
  readonly muxAssetId: string;
}

export const markUploadAssetCreated = Effect.fn("videos.markUploadAssetCreated")(function* ({
  fileUploadId,
  muxAssetId,
}: MarkUploadAssetCreatedOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan("file_upload.id", fileUploadId);
  yield* db.$transaction(
    Effect.all([
      db.videoAsset.updateMany({ where: { fileUploadId, muxAssetId: null }, data: { muxAssetId } }),
      db.videoAsset.updateMany({
        where: { fileUploadId, status: "Uploading" },
        data: { status: "Preparing" },
      }),
      db.fileUpload.updateMany({
        where: { id: fileUploadId, status: "Pending" },
        data: { status: "Uploaded" },
      }),
    ]),
  );

  return unchangedOutcome(fileUploadId);
});

export interface MarkUploadFailedOptions {
  readonly fileUploadId: string;
  readonly reason: VideoUploadFailure;
}

export const markUploadFailed = Effect.fn("videos.markUploadFailed")(function* ({
  fileUploadId,
  reason,
}: MarkUploadFailedOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "file_upload.id": fileUploadId, "video.failure": reason });
  const [errored] = yield* db.$transaction(
    Effect.all([
      db.videoAsset.updateMany({
        where: { fileUploadId, status: "Uploading" },
        data: { status: "Errored", errorMessage: UPLOAD_FAILURE_MESSAGES[reason] },
      }),
      db.fileUpload.updateMany({
        where: { id: fileUploadId, status: "Pending" },
        data: { status: "Failed" },
      }),
    ]),
  );

  return erroredOutcome({
    fileUploadId,
    count: errored.count,
    reason: UPLOAD_FAILURE_REASONS[reason],
  });
});

export interface MarkAssetDeletedOptions {
  readonly fileUploadId: string;
}

export const markAssetDeleted = Effect.fn("videos.markAssetDeleted")(function* ({
  fileUploadId,
}: MarkAssetDeletedOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan("file_upload.id", fileUploadId);
  const removed = yield* db.$transaction(
    db.videoAsset.updateMany({
      where: {
        fileUploadId,
        status: { not: "Errored" },
        fileUpload: { status: { notIn: ["MarkedForDeletion", "Deleted"] } },
      },
      data: { status: "Errored", errorMessage: REMOVED_MESSAGE },
    }),
  );

  return erroredOutcome({ fileUploadId, count: removed.count, reason: "provider" });
});
