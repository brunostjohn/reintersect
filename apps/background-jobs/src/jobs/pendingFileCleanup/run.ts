import type {
  FileCleanupRecord,
  PrunePendingFileOptions,
  RunPendingFileCleanupBatchOptions,
} from "@/jobs/types";
import { GenericError } from "@reintersect/effect/errors";
import { Array, Clock, Duration, Effect, pipe, Schema } from "effect";

const PRUNING_GRACE_PERIOD = Duration.days(7);
const FileBucketSchema = Schema.Literal("apollo", "aphrodite");

export const pendingFileCleanupCutoff = (now: number) =>
  new Date(now - Duration.toMillis(PRUNING_GRACE_PERIOD));

export const isPendingFileCleanupCandidate = (file: FileCleanupRecord, cutoff: Date) =>
  file.updatedAt.getTime() <= cutoff.getTime() &&
  (file.status === "Pending" ||
    (file.status === "Uploaded" && file.locationId === null && file.uploadLocation === null));

const prunePendingFile = Effect.fn("PendingFileCleanupJob.pruneFile")(function* ({
  cutoff,
  database,
  deleteFile,
  file,
}: PrunePendingFileOptions) {
  const claimed = yield* database.claimFile({ cutoff, file });

  yield* Effect.if(claimed, {
    onFalse: () => Effect.void,
    onTrue: () =>
      Schema.decodeUnknown(FileBucketSchema)(file.bucket).pipe(
        Effect.catchTag("ParseError", () =>
          Effect.fail(new GenericError({ message: "The file bucket is invalid." })),
        ),
        Effect.flatMap((bucket) => deleteFile(file.objectUrl, bucket)),
        Effect.zipRight(database.completeFile(file.id)),
      ),
  });
});

const reportPendingFileFailure = Effect.fn("PendingFileCleanupJob.reportFailure")(function* (
  fileId: string,
  failure: "database" | "object-storage",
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
      S3Error: () => reportPendingFileFailure(options.file.id, "object-storage"),
    }),
  );
});

export const runPendingFileCleanupBatch = Effect.fn("PendingFileCleanupJob.runBatch")(function* ({
  cutoff,
  database,
  deleteFile,
}: RunPendingFileCleanupBatchOptions) {
  const loaded = yield* database.loadFiles(cutoff);
  const files = pipe(
    loaded,
    Array.filter((file) => isPendingFileCleanupCandidate(file, cutoff)),
  );

  yield* Effect.annotateCurrentSpan({ count: files.length });
  yield* Effect.forEach(
    files,
    (file) => prunePendingFileSafely({ cutoff, database, deleteFile, file }),
    { concurrency: 5, discard: true },
  );
});

export const currentPendingFileCleanupCutoff = Effect.fn("PendingFileCleanupJob.currentCutoff")(
  function* () {
    const now = yield* Clock.currentTimeMillis;

    return pendingFileCleanupCutoff(now);
  },
);
