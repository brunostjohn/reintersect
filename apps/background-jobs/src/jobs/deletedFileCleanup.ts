import type { DeleteMarkedFileOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import { S3Service } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Duration, Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";

const DELETION_GRACE_PERIOD = Duration.days(7);
const FILE_CLEANUP_BATCH_SIZE = 100;
const FileBucketSchema = Schema.Literal("apollo", "aphrodite");

const databaseError = (message: string) => new GenericError({ message });

const deleteMarkedFile = Effect.fn("DeletedFileCleanupJob.deleteFile")(function* ({
  db,
  deleteFile,
  file,
}: DeleteMarkedFileOptions) {
  const bucket = yield* Schema.decodeUnknown(FileBucketSchema)(file.bucket).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(new GenericError({ message: "The file bucket is invalid." })),
    ),
  );

  yield* deleteFile(file.objectUrl, bucket);
  yield* db.fileUpload
    .updateMany({
      where: { id: file.id, status: "MarkedForDeletion" },
      data: { status: "Deleted" },
    })
    .pipe(
      Effect.catchTag("PrismaConnectionError", () =>
        Effect.fail(databaseError("Failed to mark a deleted file as complete.")),
      ),
    );
});

export const deleteAssetDerivative = Effect.fn("DeletedFileCleanupJob.deleteAssetDerivative")(
  function* (fileUploadId: string) {
    const db = yield* PrismaService;
    const { deleteFile } = yield* S3Service;

    const derivative = yield* db.fileUploadDerivative.findUnique({
      where: { fileUploadId },
      select: { thumbnailKey: true },
    });

    if (derivative?.thumbnailKey) yield* deleteFile(derivative.thumbnailKey, "aphrodite");
    yield* db.fileUploadDerivative.deleteMany({ where: { fileUploadId } });
  },
);

const reportDeletedFileFailure = Effect.fn("DeletedFileCleanupJob.reportFailure")(function* (
  fileId: string,
  failure: "database" | "object-storage",
) {
  yield* Effect.logError("Failed to delete a marked file", {
    failure,
    fileId,
    operation: "deleted-file-cleanup",
    status: "failed",
  });
});

const deleteMarkedFileSafely = Effect.fn("DeletedFileCleanupJob.deleteFileSafely")(function* (
  options: DeleteMarkedFileOptions,
) {
  yield* deleteAssetDerivative(options.file.id).pipe(
    logAndIgnoreFailure({
      label: "Failed to delete a marked file derivative",
      context: { fileId: options.file.id, operation: "deleted-file-cleanup" },
    }),
  );
  yield* deleteMarkedFile(options).pipe(
    Effect.catchTags({
      GenericError: () => reportDeletedFileFailure(options.file.id, "database"),
      S3Error: () => reportDeletedFileFailure(options.file.id, "object-storage"),
    }),
  );
});

export const DeletedFileCleanup = createJob({
  id: "deleted-file-cleanup",
  payload: Schema.Struct({}),
  run: Effect.fn("DeletedFileCleanupJob.run")(function* (_payload, _mutationId) {
    const db = yield* PrismaService;
    const { deleteFile } = yield* S3Service;
    const now = yield* Clock.currentTimeMillis;

    const cutoff = new Date(now - Duration.toMillis(DELETION_GRACE_PERIOD));
    const files = yield* db.fileUpload
      .findMany({
        where: { status: "MarkedForDeletion", updatedAt: { lte: cutoff } },
        orderBy: { id: "asc" },
        take: FILE_CLEANUP_BATCH_SIZE,
      })
      .pipe(
        Effect.catchTag("PrismaConnectionError", () =>
          Effect.fail(databaseError("Failed to load files awaiting deletion.")),
        ),
      );

    yield* Effect.annotateCurrentSpan({ count: files.length });
    yield* Effect.forEach(files, (file) => deleteMarkedFileSafely({ db, deleteFile, file }), {
      concurrency: 5,
      discard: true,
    });
  }),
});
