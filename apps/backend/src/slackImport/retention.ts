import { PrismaService } from "@reintersect/database";
import { AnalyticsService, S3Service } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Effect } from "effect";
import { DbError } from "#errors/index";
import { loadImportForAdmin } from "./access";

const dbFailure = (message: string) => () => new DbError({ message });

const DELETABLE_WHILE_ACTIVE = ["imported", "failed"] as const;

export interface UpdateSlackImportRetentionOptions {
  readonly importId: string;
  readonly keepExport: boolean;
}

interface DeleteStoredPartsOptions {
  readonly importId: string;
  readonly active: boolean;
}

const deleteStoredParts = Effect.fn("slackImport.deleteStoredParts")(function* ({
  importId,
  active,
}: DeleteStoredPartsOptions) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;

  const parts = yield* db.slackImportExportPart
    .findMany({
      where: {
        importId,
        objectDeletedAt: null,
        ...(active ? { status: { in: [...DELETABLE_WHILE_ACTIVE] } } : {}),
      },
      select: { id: true, objectKey: true },
      orderBy: { createdAt: "asc" },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the Slack export parts")));

  if (parts.length === 0) return 0;

  yield* Effect.forEach(
    parts,
    ({ id, objectKey }) =>
      s3.deleteAgentAttachment(objectKey).pipe(
        Effect.andThen(Clock.currentTimeMillis),
        Effect.flatMap((now) =>
          db.slackImportExportPart.update({
            where: { id },
            data: { objectDeletedAt: new Date(now) },
          }),
        ),
        logAndIgnoreFailure({
          label: "Failed to delete a stored Slack export part",
          context: { importId, partId: id },
        }),
      ),
    { discard: true },
  );

  return yield* db.slackImportExportPart
    .count({
      where: { id: { in: Array.map(parts, ({ id }) => id) }, objectDeletedAt: { not: null } },
    })
    .pipe(Effect.mapError(dbFailure("Failed to count the deleted Slack export parts")));
});

export const updateSlackImportRetention = Effect.fn("slackImport.updateRetention")(function* ({
  importId,
  keepExport,
}: UpdateSlackImportRetentionOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const { paid, slackImport } = yield* loadImportForAdmin(importId);
  const changed = slackImport.keepExport !== keepExport;

  yield* db.slackImport.update({ where: { id: importId }, data: { keepExport } }).pipe(
    Effect.mapError(dbFailure("Failed to save the Slack export retention")),
    Effect.when(() => changed),
  );

  const partsDeleted = keepExport
    ? 0
    : yield* deleteStoredParts({ importId, active: slackImport.status === "active" });

  yield* analytics
    .sessionFromAuth(paid)
    .capture("slack_export_retention_changed", {
      import_id: importId,
      keep_export: keepExport,
      parts_deleted: partsDeleted,
    })
    .pipe(Effect.when(() => changed || partsDeleted > 0));

  return { importId };
});
