import type { DeleteAssetVariantsOptions, DeleteMarkedFileOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import { attachmentVariantPrefix, isTransformableFile } from "@reintersect/effect/imageVariants";
import { S3Service } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Duration, Effect, Schema } from "effect";
import { DeletedFileCleanupDefinition } from "#jobDefinitions/deletedFileCleanup";
import { deleteAssetPartDocuments } from "#jobs/meilisearch/assetPartDocuments";
import { implementJob } from "#lib/jobs/index";
import { videoCleanupDeleters } from "./videoCleanup";

const DELETION_GRACE_PERIOD = Duration.days(7);
const FILE_CLEANUP_BATCH_SIZE = 100;
const FileBucketSchema = Schema.Literal("apollo", "aphrodite", "mux");

const databaseError = (message: string) => new GenericError({ message });

const deleteMarkedFile = Effect.fn("DeletedFileCleanupJob.deleteFile")(function* ({
  db,
  deleteFile,
  deleteVideoResources,
  file,
}: DeleteMarkedFileOptions) {
  const bucket = yield* Schema.decodeUnknown(FileBucketSchema)(file.bucket).pipe(
    Effect.catchTag("ParseError", () =>
      Effect.fail(new GenericError({ message: "The file bucket is invalid." })),
    ),
  );

  yield* deleteVideoResources(file);
  if (bucket !== "mux") yield* deleteFile(file.objectUrl, bucket);
  yield* db.videoAsset
    .deleteMany({ where: { fileUploadId: file.id } })
    .pipe(
      Effect.catchTag("PrismaConnectionError", () =>
        Effect.fail(databaseError("Failed to delete a marked file's video asset.")),
      ),
    );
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
    yield* db.fileUploadPart.deleteMany({ where: { fileUploadId } });
    yield* db.fileUploadDerivative.deleteMany({ where: { fileUploadId } });
    yield* deleteAssetPartDocuments(fileUploadId);
  },
);

export const deleteAssetVariants = Effect.fn("DeletedFileCleanupJob.deleteAssetVariants")(
  function* ({ fileUploadId, fileName, mimeType, orgId }: DeleteAssetVariantsOptions) {
    const { deleteFiles, listKeys } = yield* S3Service;

    if (!(isTransformableFile({ fileName, mimeType }) || mimeType.startsWith("video/"))) return;

    const keys = yield* listKeys({
      bucket: "aphrodite",
      prefix: attachmentVariantPrefix({ orgId, fileUploadId }),
    });
    yield* Effect.annotateCurrentSpan({ fileUploadId, variantCount: keys.length });
    yield* deleteFiles({ bucket: "aphrodite", keys }).pipe(Effect.when(() => keys.length > 0));
  },
  (effect, { fileUploadId }) =>
    effect.pipe(
      logAndIgnoreFailure({
        label: "Failed to delete an attachment variant ladder",
        context: { fileId: fileUploadId },
      }),
    ),
);

const reportDeletedFileFailure = Effect.fn("DeletedFileCleanupJob.reportFailure")(function* (
  fileId: string,
  failure: "database" | "object-storage" | "video-provider",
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
  yield* deleteAssetVariants({
    fileUploadId: options.file.id,
    fileName: options.file.fileName,
    mimeType: options.file.mimeType,
    orgId: options.file.member.organizationId,
  });
  yield* deleteMarkedFile(options).pipe(
    Effect.catchTags({
      GenericError: () => reportDeletedFileFailure(options.file.id, "database"),
      MuxError: () => reportDeletedFileFailure(options.file.id, "video-provider"),
      S3Error: () => reportDeletedFileFailure(options.file.id, "object-storage"),
    }),
  );
});

export const DeletedFileCleanup = implementJob(DeletedFileCleanupDefinition, {
  run: Effect.fn("DeletedFileCleanupJob.run")(function* (_payload, _mutationId) {
    const db = yield* PrismaService;
    const { deleteFile } = yield* S3Service;
    const now = yield* Clock.currentTimeMillis;

    const { deleteVideoResources } = yield* videoCleanupDeleters;
    const cutoff = new Date(now - Duration.toMillis(DELETION_GRACE_PERIOD));
    const files = yield* db.fileUpload
      .findMany({
        where: { status: "MarkedForDeletion", updatedAt: { lte: cutoff } },
        orderBy: { id: "asc" },
        select: {
          bucket: true,
          fileName: true,
          id: true,
          member: { select: { organizationId: true } },
          mimeType: true,
          objectUrl: true,
          videoAsset: { select: { muxAssetId: true, muxUploadId: true } },
        },
        take: FILE_CLEANUP_BATCH_SIZE,
      })
      .pipe(
        Effect.catchTag("PrismaConnectionError", () =>
          Effect.fail(databaseError("Failed to load files awaiting deletion.")),
        ),
      );

    yield* Effect.annotateCurrentSpan({ count: files.length });
    yield* Effect.forEach(
      files,
      (file) => deleteMarkedFileSafely({ db, deleteFile, deleteVideoResources, file }),
      { concurrency: 5, discard: true },
    );
  }),
});
