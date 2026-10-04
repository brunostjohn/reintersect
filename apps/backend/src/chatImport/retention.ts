import type { Prisma } from "@reintersect/database";
import type {
  ChatImportStatus,
  ChatImportTrackStatus,
} from "@reintersect/database/generatedClient";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, S3Service } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Effect } from "effect";
import { DbError } from "#errors/index";
import { loadImportForAdmin } from "./access";

const dbFailure = (message: string) => () => new DbError({ message });

const DELETABLE_WHILE_ACTIVE = ["imported", "failed"] as const;

const FILE_TRACK_SETTLED: ReadonlyArray<ChatImportTrackStatus> = ["completed", "skipped"];

const RESUMABLE_STATUSES: ReadonlyArray<ChatImportStatus> = ["active", "failed"];

const archiveMediaStillNeeded = (chatImport: Prisma.ChatImportModel) =>
  chatImport.provider === "discord" &&
  chatImport.source === "export" &&
  Array.contains(RESUMABLE_STATUSES, chatImport.status) &&
  !Array.contains(FILE_TRACK_SETTLED, chatImport.filesStatus);

export interface UpdateChatImportRetentionOptions {
  readonly importId: string;
  readonly keepExport: boolean;
}

interface DeleteStoredPartsOptions {
  readonly importId: string;
  readonly active: boolean;
}

const deleteStoredParts = Effect.fn("chatImport.deleteStoredParts")(function* ({
  importId,
  active,
}: DeleteStoredPartsOptions) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;

  const parts = yield* db.chatImportExportPart
    .findMany({
      where: {
        importId,
        objectDeletedAt: null,
        ...(active ? { status: { in: [...DELETABLE_WHILE_ACTIVE] } } : {}),
      },
      select: { id: true, objectKey: true },
      orderBy: { createdAt: "asc" },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the export parts")));

  if (parts.length === 0) return 0;

  yield* Effect.forEach(
    parts,
    ({ id, objectKey }) =>
      s3.deleteAgentAttachment(objectKey).pipe(
        Effect.andThen(Clock.currentTimeMillis),
        Effect.flatMap((now) =>
          db.chatImportExportPart.update({
            where: { id },
            data: { objectDeletedAt: new Date(now) },
          }),
        ),
        logAndIgnoreFailure({
          label: "Failed to delete a stored export part",
          context: { importId, partId: id },
        }),
      ),
    { discard: true },
  );

  return yield* db.chatImportExportPart
    .count({
      where: { id: { in: Array.map(parts, ({ id }) => id) }, objectDeletedAt: { not: null } },
    })
    .pipe(Effect.mapError(dbFailure("Failed to count the deleted export parts")));
});

export const updateChatImportRetention = Effect.fn("chatImport.updateRetention")(function* ({
  importId,
  keepExport,
}: UpdateChatImportRetentionOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const { paid, chatImport } = yield* loadImportForAdmin(importId);
  const changed = chatImport.keepExport !== keepExport;

  yield* db.chatImport.update({ where: { id: importId }, data: { keepExport } }).pipe(
    Effect.mapError(dbFailure("Failed to save the export retention")),
    Effect.when(() => changed),
  );

  const partsDeleted =
    keepExport || archiveMediaStillNeeded(chatImport)
      ? 0
      : yield* deleteStoredParts({ importId, active: chatImport.status === "active" });

  yield* analytics
    .sessionFromAuth(paid)
    .capture("import_export_retention_changed", {
      import_id: importId,
      provider: chatImport.provider,
      keep_export: keepExport,
      parts_deleted: partsDeleted,
    })
    .pipe(Effect.when(() => changed || partsDeleted > 0));

  return { importId };
});
