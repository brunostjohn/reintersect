import type { PrismaService } from "@reintersect/database";
import type { ClaimPendingFileOptions, PendingFileCleanupDatabase } from "#jobs/types";
import { GenericError } from "@reintersect/effect/errors";
import { Array, Effect, Match, Option, pipe } from "effect";
import { isUnattachedAgentAttachment } from "./run";

const FILE_CLEANUP_BATCH_SIZE = 100;

const databaseError = (message: string) => new GenericError({ message });

const failDatabase = Effect.fn("PendingFileCleanupJob.failDatabase")(function* (message: string) {
  return yield* databaseError(message);
});

const queuedAttachmentIds = Effect.fn("PendingFileCleanupJob.queuedAttachmentIds")(function* (
  db: PrismaService,
  candidateIds: ReadonlyArray<string>,
) {
  if (candidateIds.length === 0) return new Set<string>();

  const queued = yield* db.memberAgentConversationQueuedMessage
    .findMany({
      where: {
        status: { in: ["Pending", "Claimed"] },
        attachmentIds: { hasSome: [...candidateIds] },
      },
      select: { attachmentIds: true },
    })
    .pipe(
      Effect.catchTag("PrismaConnectionError", () =>
        failDatabase("Failed to load files awaiting pruning."),
      ),
    );

  return new Set(queued.flatMap((row) => row.attachmentIds));
});

export const makePendingFileCleanupDatabase = (db: PrismaService): PendingFileCleanupDatabase => {
  const loadFiles = Effect.fn("PendingFileCleanupJob.loadFiles")(function* (cutoff: Date) {
    const files = yield* db.fileUpload
      .findMany({
        where: {
          updatedAt: { lte: cutoff },
          OR: [
            { status: "Pending" },
            { status: "Uploaded", uploadLocation: null, locationId: null },
            {
              status: "Uploaded",
              uploadLocation: null,
              agentAttachmentSource: { not: null },
              agentConversationAttachment: { is: null },
            },
          ],
        },
        select: {
          agentAttachmentSource: true,
          agentConversationAttachment: { select: { id: true } },
          bucket: true,
          fileName: true,
          id: true,
          locationId: true,
          member: { select: { organizationId: true } },
          mimeType: true,
          objectUrl: true,
          status: true,
          updatedAt: true,
          uploadLocation: true,
          videoAsset: { select: { muxAssetId: true, muxUploadId: true } },
        },
        orderBy: { id: "asc" },
        take: FILE_CLEANUP_BATCH_SIZE,
      })
      .pipe(
        Effect.catchTag("PrismaConnectionError", () =>
          failDatabase("Failed to load files awaiting pruning."),
        ),
      );
    const queued = yield* queuedAttachmentIds(
      db,
      pipe(
        files,
        Array.filter(isUnattachedAgentAttachment),
        Array.map((file) => file.id),
      ),
    );

    return pipe(
      files,
      Array.filter((file) => !queued.has(file.id)),
    );
  });

  const claimFile = Effect.fn("PendingFileCleanupJob.claimFile")(function* ({
    cutoff,
    file,
  }: ClaimPendingFileOptions) {
    const uploadedGuard = isUnattachedAgentAttachment(file)
      ? ({ uploadLocation: null, agentConversationAttachment: { is: null } } as const)
      : ({ locationId: null, uploadLocation: null } as const);
    const locationGuard = Match.value(file.status).pipe(
      Match.when("Uploaded", () => uploadedGuard),
      Match.orElse(() => ({})),
    );
    const failClaim = Effect.fn("PendingFileCleanupJob.failClaim")(function* () {
      return yield* failDatabase("Failed to claim an unassociated file for pruning.");
    });

    const stillQueued = yield* Effect.if(isUnattachedAgentAttachment(file), {
      onFalse: () => Effect.succeed(false),
      onTrue: () =>
        db.memberAgentConversationQueuedMessage
          .findFirst({
            where: {
              status: { in: ["Pending", "Claimed"] },
              attachmentIds: { has: file.id },
            },
            select: { id: true },
          })
          .pipe(
            Effect.map(Option.fromNullable),
            Effect.map(Option.isSome),
            Effect.catchTag("PrismaConnectionError", failClaim),
          ),
    });
    if (stillQueued) return false;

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
      onTrue: () =>
        db.videoAsset.deleteMany({ where: { fileUploadId: fileId } }).pipe(
          Effect.catchTags({
            PrismaConnectionError: failCompletion,
            PrismaForeignKeyConstraintError: failCompletion,
            PrismaRelationViolationError: failCompletion,
            PrismaTransactionConflictError: failCompletion,
          }),
        ),
    });
  });

  return { claimFile, completeFile, loadFiles };
};
