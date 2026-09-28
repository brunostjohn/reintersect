import type { SlackImportFinalizeReason, SlackImportRow } from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import { Slack } from "@reintersect/effect/services";
import { Array, Clock, Effect, Match, Option } from "effect";
import { importAnalyticsSession, importToken, transitionTrack } from "#slackImport/runState";
import { SlackImportScheduling } from "#slackImport/scheduling";

const TERMINAL_TRACK_STATUSES = ["completed", "skipped", "failed"];

const IN_FLIGHT_PART_STATUSES = ["uploaded", "inspecting", "inspected", "importing"] as const;

export const completeFileTrickle = Effect.fn("slackImport.completeFileTrickle")(function* (
  importId: string,
) {
  const db = yield* PrismaService;
  const scheduling = yield* SlackImportScheduling;

  const completed = yield* transitionTrack({
    importId,
    track: "files",
    from: ["running"],
    to: "completed",
  });

  if (!completed) return;

  const row = yield* db.slackImport.findUniqueOrThrow({ where: { id: importId } });
  const session = yield* importAnalyticsSession(row);

  yield* db.slackImport.update({ where: { id: importId }, data: { filesEstimatedEndAt: null } });
  yield* Option.match(session, {
    onNone: () => Effect.void,
    onSome: (analytics) =>
      analytics.capture("slack_import_files_completed", {
        import_id: importId,
        files: row.filesDownloaded,
        bytes: row.filesBytes,
        skipped: row.filesSkipped,
        failed: row.filesFailed,
        $insert_id: `slack-import-files-completed-${importId}`,
      }),
  });
  yield* scheduling.finalize({ importId, reason: "completed" });
});

const tracksSettled = (row: SlackImportRow) =>
  Array.every(
    [row.snapshotStatus, row.proposalStatus, row.extrasStatus, row.memoryStatus],
    (status) => status !== "queued" && status !== "running",
  ) &&
  Array.contains(TERMINAL_TRACK_STATUSES, row.messagesStatus) &&
  Array.contains(TERMINAL_TRACK_STATUSES, row.filesStatus);

export const isReadyToFinalize = Effect.fn("slackImport.isReadyToFinalize")(function* (
  row: SlackImportRow,
) {
  const db = yield* PrismaService;

  if (row.status !== "active" || !tracksSettled(row)) return false;

  const partsInFlight = yield* db.slackImportExportPart.count({
    where: { importId: row.id, status: { in: [...IN_FLIGHT_PART_STATUSES] } },
  });
  const promotionsPending = yield* db.slackImportGroup.count({
    where: {
      importId: row.id,
      confirmed: true,
      promotionCompletedAt: null,
      team: { slackArchiveMessages: { some: { importId: row.id } } },
    },
  });

  return partsInFlight === 0 && promotionsPending === 0;
});

const revokeImportToken = Effect.fn("slackImport.revokeImportToken")(function* (importId: string) {
  const slack = yield* Slack;

  yield* importToken(importId).pipe(
    Effect.flatMap(slack.revokeToken),
    Effect.catchAll((error) =>
      Effect.logWarning("Could not revoke the Slack import token", { cause: error._tag }),
    ),
  );
});

const idleStatus = (row: SlackImportRow) =>
  Match.value(row).pipe(
    Match.when({ status: "failed" }, () => "failed" as const),
    Match.when(
      ({ messagesImported }) => messagesImported > 0,
      () => "completed" as const,
    ),
    Match.orElse(() => "cancelled" as const),
  );

const finalStatus = (row: SlackImportRow, reason: SlackImportFinalizeReason) =>
  Match.value(reason).pipe(
    Match.when("completed", () => "completed" as const),
    Match.when("cancelled", () => "cancelled" as const),
    Match.when("idle", () => idleStatus(row)),
    Match.exhaustive,
  );

interface FinalizeSlackImportOptions {
  readonly importId: string;
  readonly reason: SlackImportFinalizeReason;
}

export const finalizeSlackImport = Effect.fn("slackImport.finalize")(function* ({
  importId,
  reason,
}: FinalizeSlackImportOptions) {
  const db = yield* PrismaService;

  const row = Option.fromNullable(
    yield* db.slackImport.findUnique({ where: { id: importId }, include: { private: true } }),
  );

  if (Option.isNone(row)) return false;

  const imported = row.value;
  const ready = yield* Match.value(reason).pipe(
    Match.when("completed", () => isReadyToFinalize(imported)),
    Match.when("cancelled", () =>
      Effect.succeed(imported.status === "cancelled" || imported.status === "failed"),
    ),
    Match.when("idle", () =>
      Effect.succeed(imported.status === "active" || imported.status === "failed"),
    ),
    Match.exhaustive,
  );
  const hasToken = Boolean(imported.private?.tokenEnvelope);

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.finalize.reason": reason,
    "slack_import.finalize.ready": ready,
  });

  const settled =
    imported.status !== "active" && !hasToken && imported.activeOrganizationId === null;

  if (!ready || settled) return false;

  const now = new Date(yield* Clock.currentTimeMillis);

  yield* revokeImportToken(importId).pipe(Effect.when(() => hasToken));
  yield* db.slackImportPrivate.updateMany({ where: { importId }, data: { tokenEnvelope: null } });

  const status = finalStatus(imported, reason);
  const finalized = yield* db.slackImport.updateMany({
    where: { id: importId, status: imported.status },
    data: {
      status,
      wizardStep: status === "completed" ? "done" : imported.wizardStep,
      completedAt: imported.completedAt ?? now,
      tokenRevokedAt: hasToken ? now : imported.tokenRevokedAt,
      activeOrganizationId: null,
      filesNextRunAt: null,
      filesEstimatedEndAt: null,
    },
  });

  return finalized.count > 0;
});
