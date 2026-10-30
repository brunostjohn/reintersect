import type { ChatImportFinalizeReason, ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Slack } from "@reintersect/effect/services";
import { Array, Clock, Effect, Match, Option } from "effect";
import { reconcileImportLateRows } from "#chatImport/chat/reconcile";
import { isDiscordBotImport } from "#chatImport/discord/lifecycle/bot";
import { leaveDiscordGuildOnceHistorySettled } from "#chatImport/discord/lifecycle/settled";
import { deleteExportObject } from "#chatImport/exportArchive";
import {
  importAnalyticsSession,
  importToken,
  loadActiveImport,
  transitionTrack,
} from "#chatImport/runState";
import { ChatImportScheduling } from "#chatImport/scheduling";

const TERMINAL_TRACK_STATUSES = ["completed", "skipped", "failed"];

const IN_FLIGHT_PART_STATUSES = ["uploaded", "inspecting", "inspected", "importing"] as const;

export const completeFileTrickle = Effect.fn("chatImport.completeFileTrickle")(function* (
  importId: string,
) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const running = Option.filter(
    yield* loadActiveImport(importId),
    ({ filesStatus }) => filesStatus === "running",
  );

  if (Option.isNone(running)) return;

  yield* reconcileImportLateRows(running.value);

  const completed = yield* transitionTrack({
    importId,
    track: "files",
    from: ["running"],
    to: "completed",
  });

  if (!completed) return;

  const row = yield* db.chatImport.findUniqueOrThrow({ where: { id: importId } });
  const session = yield* importAnalyticsSession(row);

  yield* db.chatImport.update({ where: { id: importId }, data: { filesEstimatedEndAt: null } });
  yield* Option.match(session, {
    onNone: () => Effect.void,
    onSome: (analytics) =>
      analytics.capture("import_files_completed", {
        import_id: importId,
        provider: row.provider,
        files: row.filesDownloaded,
        bytes: row.filesBytes,
        skipped: row.filesSkipped,
        failed: row.filesFailed,
        $insert_id: `chat-import-files-completed-${importId}`,
      }),
  });
  yield* leaveDiscordGuildOnceHistorySettled(importId);
  yield* scheduling.finalize({ importId, reason: "completed" });
});

const tracksSettled = (row: ChatImportRow) =>
  Array.every(
    [row.snapshotStatus, row.proposalStatus, row.extrasStatus],
    (status) => status !== "queued" && status !== "running",
  ) &&
  Array.contains(TERMINAL_TRACK_STATUSES, row.messagesStatus) &&
  Array.contains(TERMINAL_TRACK_STATUSES, row.filesStatus);

export const isReadyToFinalize = Effect.fn("chatImport.isReadyToFinalize")(function* (
  row: ChatImportRow,
) {
  const db = yield* PrismaService;

  if (row.status !== "active" || !tracksSettled(row)) return false;

  const partsInFlight = yield* db.chatImportExportPart.count({
    where: { importId: row.id, status: { in: [...IN_FLIGHT_PART_STATUSES] } },
  });
  const promotionsPending = yield* db.chatImportGroup.count({
    where: {
      importId: row.id,
      confirmed: true,
      promotionCompletedAt: null,
      team: { chatArchiveMessages: { some: { importId: row.id } } },
    },
  });

  return partsInFlight === 0 && promotionsPending === 0;
});

const revokeImportToken = Effect.fn("chatImport.revokeImportToken")(function* (importId: string) {
  const slack = yield* Slack;

  yield* importToken(importId).pipe(
    Effect.flatMap(slack.revokeToken),
    Effect.catchAll((error) =>
      Effect.logWarning("Could not revoke the Slack import token", { cause: error._tag }),
    ),
  );
});

const releaseExportParts = Effect.fn("chatImport.releaseExportParts")(function* ({
  id: importId,
  keepExport,
}: ChatImportRow) {
  const db = yield* PrismaService;

  if (keepExport) return;

  const parts = yield* db.chatImportExportPart.findMany({
    where: { importId, status: "imported", objectDeletedAt: null },
    select: { id: true, objectKey: true },
  });

  yield* Effect.annotateCurrentSpan({ "chat_import.finalize.parts_released": parts.length });
  yield* Effect.forEach(
    parts,
    ({ id, objectKey }) =>
      Effect.gen(function* () {
        yield* deleteExportObject(objectKey);

        const deletedAt = yield* Clock.currentTimeMillis;

        yield* db.chatImportExportPart.update({
          where: { id },
          data: { objectDeletedAt: new Date(deletedAt) },
        });
      }),
    { discard: true },
  );
});

const idleStatus = (row: ChatImportRow) =>
  Match.value(row).pipe(
    Match.when({ status: "failed" }, () => "failed" as const),
    Match.when(
      ({ messagesImported }) => messagesImported > 0,
      () => "completed" as const,
    ),
    Match.orElse(() => "cancelled" as const),
  );

const finalStatus = (row: ChatImportRow, reason: ChatImportFinalizeReason) =>
  Match.value(reason).pipe(
    Match.when("completed", () => "completed" as const),
    Match.when("cancelled", () => "cancelled" as const),
    Match.when("idle", () => idleStatus(row)),
    Match.exhaustive,
  );

interface FinalizeChatImportOptions {
  readonly importId: string;
  readonly reason: ChatImportFinalizeReason;
}

export const finalizeChatImport = Effect.fn("chatImport.finalize")(function* ({
  importId,
  reason,
}: FinalizeChatImportOptions) {
  const db = yield* PrismaService;

  const row = Option.fromNullable(
    yield* db.chatImport.findUnique({ where: { id: importId }, include: { private: true } }),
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
  const holdsBot =
    isDiscordBotImport(imported) &&
    imported.botLeftAt === null &&
    imported.sourceWorkspaceId !== null;

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.finalize.reason": reason,
    "slack_import.finalize.ready": ready,
    "chat_import.finalize.holds_bot": holdsBot,
  });

  const settled =
    imported.status !== "active" &&
    !hasToken &&
    !holdsBot &&
    imported.activeOrganizationId === null;

  if (!ready || settled) return false;

  const now = new Date(yield* Clock.currentTimeMillis);

  yield* revokeImportToken(importId).pipe(Effect.when(() => hasToken));
  yield* Effect.flatMap(ChatImportScheduling, (scheduling) =>
    scheduling.discordLeave({ importId }),
  ).pipe(Effect.when(() => holdsBot));
  yield* releaseExportParts(imported);
  yield* db.chatImportPrivate.updateMany({
    where: { importId },
    data: { tokenEnvelope: null, botTokenEnvelope: null },
  });

  const status = finalStatus(imported, reason);
  const finalized = yield* db.chatImport.updateMany({
    where: { id: importId, status: imported.status },
    data: {
      status,
      wizardStep: status === "completed" ? "done" : imported.wizardStep,
      completedAt: imported.completedAt ?? now,
      tokenRevokedAt: hasToken ? now : imported.tokenRevokedAt,
      slackBotConnected: false,
      activeOrganizationId: null,
      filesNextRunAt: null,
      filesEstimatedEndAt: null,
    },
  });

  return finalized.count > 0;
});
