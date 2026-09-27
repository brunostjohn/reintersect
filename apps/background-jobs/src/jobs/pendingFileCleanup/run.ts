import type {
  FileCleanupRecord,
  FileObjectDeleters,
  PrunePendingFileOptions,
  RunPendingFileCleanupBatchOptions,
} from "#jobs/types";
import { GenericError } from "@reintersect/effect/errors";
import { Array, Clock, Duration, Effect, pipe, Schema } from "effect";
import { deleteAssetVariants } from "#jobs/deletedFileCleanup";

const PRUNING_GRACE_PERIOD = Duration.days(7);
const FileBucketSchema = Schema.Literal("apollo", "aphrodite");

export const pendingFileCleanupCutoff = (now: number) =>
  new Date(now - Duration.toMillis(PRUNING_GRACE_PERIOD));

export const isUnattachedAgentAttachment = (file: FileCleanupRecord) =>
  file.agentAttachmentSource !== null && file.agentConversationAttachment === null;

export const isPendingFileCleanupCandidate = (file: FileCleanupRecord, cutoff: Date) =>
  file.updatedAt.getTime() <= cutoff.getTime() &&
  (file.status === "Pending" ||
    (file.status === "Uploaded" &&
      file.uploadLocation === null &&
      (file.locationId === null || isUnattachedAgentAttachment(file))));

interface DeleteFileObjectOptions extends FileObjectDeleters {
  readonly file: FileCleanupRecord;
}

const deleteFileObject = Effect.fn("PendingFileCleanupJob.deleteFileObject")(function* ({
  agentAttachmentsBucket,
  deleteAgentAttachment,
  deleteFile,
  deleteVideoResources,
  file,
}: DeleteFileObjectOptions) {
  if (file.videoAsset !== null) yield* deleteVideoResources(file);
  if (file.bucket === "mux") return;
  if (file.bucket === agentAttachmentsBucket) return yield* deleteAgentAttachment(file.objectUrl);

  const bucket = yield* Schema.decodeUnknown(FileBucketSchema)(file.bucket).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(new GenericError({ message: "The file bucket is invalid." })),
    ),
  );

  yield* deleteFile(file.objectUrl, bucket);
});

const prunePendingFile = Effect.fn("PendingFileCleanupJob.pruneFile")(function* ({
  cutoff,
  database,
  file,
  ...deleters
}: PrunePendingFileOptions) {
  const claimed = yield* database.claimFile({ cutoff, file });

  yield* Effect.if(claimed, {
    onFalse: () => Effect.void,
    onTrue: () =>
      deleteFileObject({ ...deleters, file }).pipe(
        Effect.zipRight(
          deleteAssetVariants({
            fileUploadId: file.id,
            fileName: file.fileName,
            mimeType: file.mimeType,
            orgId: file.member.organizationId,
          }),
        ),
        Effect.zipRight(database.completeFile(file.id)),
      ),
  });
});

const reportPendingFileFailure = Effect.fn("PendingFileCleanupJob.reportFailure")(function* (
  fileId: string,
  failure: "database" | "object-storage" | "video-provider",
) {
  yield* Effect.logError("Failed to prune an unassociated file", {
    failure,
    fileId,
    operation: "pending-file-cleanup",
    status: "failed",
  });
});

const prunePendingFileSafely = Effect.fn("PendingFileCleanupJob.pruneFileSafely")(function* (
  options: PrunePendingFileOptions,
) {
  yield* prunePendingFile(options).pipe(
    Effect.catchTags({
      GenericError: () => reportPendingFileFailure(options.file.id, "database"),
      MuxError: () => reportPendingFileFailure(options.file.id, "video-provider"),
      S3Error: () => reportPendingFileFailure(options.file.id, "object-storage"),
    }),
  );
});

export const runPendingFileCleanupBatch = Effect.fn("PendingFileCleanupJob.runBatch")(function* ({
  cutoff,
  database,
  ...deleters
}: RunPendingFileCleanupBatchOptions) {
  const loaded = yield* database.loadFiles(cutoff);
  const files = pipe(
    loaded,
    Array.filter((file) => isPendingFileCleanupCandidate(file, cutoff)),
  );

  yield* Effect.annotateCurrentSpan({ count: files.length });
  yield* Effect.forEach(
    files,
    (file) => prunePendingFileSafely({ ...deleters, cutoff, database, file }),
    { concurrency: 5, discard: true },
  );
});

export const currentPendingFileCleanupCutoff = Effect.fn("PendingFileCleanupJob.currentCutoff")(
  function* () {
    const now = yield* Clock.currentTimeMillis;

    return pendingFileCleanupCutoff(now);
  },
);
