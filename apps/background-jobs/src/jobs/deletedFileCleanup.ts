import { PrismaService } from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import { S3Service } from "@reintersect/effect/services";
import { Duration, Effect, Schema } from "effect";
import { createJob } from "@/lib/jobs";

const DELETION_GRACE_PERIOD = Duration.days(7);
const getDeletionGracePeriod = () =>
  new Date(Date.now() - Duration.toMillis(DELETION_GRACE_PERIOD));

export const DeletedFileCleanup = createJob({
  id: "deleted-file-cleanup",
  payload: Schema.Struct({}),
  run: Effect.fn("DeletedFileCleanupJob.run")(function* (_payload, _mutationId) {
    const db = yield* PrismaService;
    const { deleteFile } = yield* S3Service;

    const files = yield* db.fileUpload
      .findMany({
        where: { status: "MarkedForDeletion", updatedAt: { lte: getDeletionGracePeriod() } },
      })
      .pipe(Effect.mapError((e) => new GenericError({ message: e.message })));

    yield* Effect.annotateCurrentSpan({ count: files.length });

    yield* Effect.forEach(
      files,
      (file) =>
        Effect.gen(function* () {
          yield* deleteFile(file.objectUrl, file.bucket as "apollo" | "aphrodite");
          yield* db.fileUpload
            .update({ where: { id: file.id }, data: { status: "Deleted" } })
            .pipe(Effect.mapError((e) => new GenericError({ message: e.message })));
        }).pipe(
          Effect.catchAll((e) =>
            Effect.logError("Failed to delete file", { fileId: file.id, cause: e }),
          ),
        ),
      { concurrency: 5 },
    );
  }),
});
