import type { PrismaService } from "@reintersect/database";
import type { ClaimPendingFileOptions, PendingFileCleanupDatabase } from "@/jobs/types";
import { GenericError } from "@reintersect/effect/errors";
import { Effect, Match } from "effect";

const FILE_CLEANUP_BATCH_SIZE = 100;

const databaseError = (message: string) => new GenericError({ message });

const failDatabase = Effect.fn("PendingFileCleanupJob.failDatabase")(function* (message: string) {
  return yield* Effect.fail(databaseError(message));
});

export const makePendingFileCleanupDatabase = (db: PrismaService): PendingFileCleanupDatabase => {
  const loadFiles = Effect.fn("PendingFileCleanupJob.loadFiles")(function* (cutoff: Date) {
    return yield* db.fileUpload
      .findMany({
        where: {
          updatedAt: { lte: cutoff },
          OR: [
            { status: "Pending" },
            { status: "Uploaded", uploadLocation: null, locationId: null },
          ],
        },
        orderBy: { id: "asc" },
        take: FILE_CLEANUP_BATCH_SIZE,
      })
      .pipe(
        Effect.catchTag("PrismaConnectionError", () =>
          failDatabase("Failed to load files awaiting pruning."),
        ),
      );
  });

  const claimFile = Effect.fn("PendingFileCleanupJob.claimFile")(function* ({
    cutoff,
    file,
  }: ClaimPendingFileOptions) {
    const locationGuard = Match.value(file.status).pipe(
      Match.when("Uploaded", () => ({ locationId: null, uploadLocation: null }) as const),
      Match.orElse(() => ({})),
    );
    const failClaim = Effect.fn("PendingFileCleanupJob.failClaim")(function* () {
      return yield* failDatabase("Failed to claim an unassociated file for pruning.");
    });
    const claimed = yield* db.fileUpload
      .updateMany({
        where: {
          ...locationGuard,
          id: file.id,
          status: file.status,
          updatedAt: { equals: file.updatedAt, lte: cutoff },
        },
        data: {
          status: "MarkedForDeletion",
          updatedAt: file.updatedAt,
        },
      })
      .pipe(
        Effect.catchTags({
          PrismaConnectionError: failClaim,
          PrismaDbConstraintError: failClaim,
          PrismaForeignKeyConstraintError: failClaim,
          PrismaInputValidationError: failClaim,
          PrismaMissingRequiredValueError: failClaim,
          PrismaTransactionConflictError: failClaim,
          PrismaUniqueConstraintError: failClaim,
          PrismaValueOutOfRangeError: failClaim,
          PrismaValueTooLongError: failClaim,
        }),
      );

    return claimed.count === 1;
  });

  const completeFile = Effect.fn("PendingFileCleanupJob.completeFile")(function* (fileId: string) {
    const failCompletion = Effect.fn("PendingFileCleanupJob.failCompletion")(function* () {
      return yield* failDatabase("Failed to mark a pruned file as complete.");
    });
    const completed = yield* db.fileUpload
      .updateMany({
        where: { id: fileId, status: "MarkedForDeletion" },
        data: { status: "Pruned" },
      })
      .pipe(
        Effect.catchTags({
          PrismaConnectionError: failCompletion,
          PrismaDbConstraintError: failCompletion,
          PrismaForeignKeyConstraintError: failCompletion,
          PrismaInputValidationError: failCompletion,
          PrismaMissingRequiredValueError: failCompletion,
          PrismaTransactionConflictError: failCompletion,
          PrismaUniqueConstraintError: failCompletion,
          PrismaValueOutOfRangeError: failCompletion,
          PrismaValueTooLongError: failCompletion,
        }),
      );

    yield* Effect.if(completed.count === 1, {
      onFalse: () => failCompletion(),
      onTrue: () => Effect.void,
    });
  });

  return { claimFile, completeFile, loadFiles };
};
