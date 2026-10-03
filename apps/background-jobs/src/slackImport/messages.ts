import type {
  SlackImportFailureCode,
  SlackImportRow,
  SlackImportTrackStatus,
} from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Duration, Effect, Match, Option, Predicate } from "effect";
import { reconcileImportTotals } from "#slackImport/archiveTotals";
import { SLACK_MESSAGES_EXTRAS_WAIT } from "#slackImport/constants";
import {
  deleteExportObject,
  fixMessagesWindow,
  markPartFailed,
  openExportPart,
} from "#slackImport/exportArchive";
import { scheduleImportFollowUps } from "#slackImport/messageFollowUps";
import { importPart } from "#slackImport/messagePart";
import {
  failImport,
  failureCodeFor,
  importAnalyticsSession,
  loadActiveImport,
  transitionTrack,
} from "#slackImport/runState";
import { SlackImportScheduling } from "#slackImport/scheduling";

const PENDING_PART_STATUSES = [
  "reserved",
  "uploaded",
  "inspecting",
  "inspected",
  "importing",
] as const;

const TRACK_UNSETTLED: ReadonlyArray<SlackImportTrackStatus> = ["queued", "running"];

const CIRCLES_READY: ReadonlyArray<SlackImportTrackStatus> = ["idle", "completed"];

const isConfirmed = ({ circlesConfirmedAt, optionsConfirmedAt }: SlackImportRow) =>
  circlesConfirmedAt !== null && optionsConfirmedAt !== null;

export const isReadyForMessages = (row: SlackImportRow) =>
  isConfirmed(row) && Array.contains(CIRCLES_READY, row.circlesStatus);

const isAwaitingCircles = (row: SlackImportRow) =>
  isConfirmed(row) && Array.contains(TRACK_UNSETTLED, row.circlesStatus);

const messagesGate = (row: SlackImportRow) =>
  Match.value(row).pipe(
    Match.when(isAwaitingCircles, () => "waitForCircles" as const),
    Match.when(Predicate.not(isReadyForMessages), () => "stop" as const),
    Match.when(
      ({ extrasStatus }) => Array.contains(TRACK_UNSETTLED, extrasStatus),
      () => "waitForExtras" as const,
    ),
    Match.orElse(() => "proceed" as const),
  );

const owesFollowUps = ({ messagesStatus, followUpsScheduledAt }: SlackImportRow) =>
  Array.contains(TRACK_UNSETTLED, messagesStatus) ||
  (messagesStatus === "completed" && followUpsScheduledAt === null);

const keepsExport = (importId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.slackImport.findUnique({ where: { id: importId }, select: { keepExport: true } }).pipe(
      Effect.map((row) =>
        Option.fromNullable(row).pipe(
          Option.map(({ keepExport }) => keepExport),
          Option.getOrElse(() => true),
        ),
      ),
    ),
  );

export const completeMessagesIfDone = Effect.fn("slackImport.completeMessagesIfDone")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const pending = yield* db.slackImportExportPart.count({
    where: { importId, status: { in: [...PENDING_PART_STATUSES] } },
  });
  const imported = yield* db.slackImportExportPart.count({
    where: { importId, status: "imported" },
  });

  if (pending > 0) return;

  if (imported === 0) {
    const failed = yield* db.slackImportExportPart.count({ where: { importId, status: "failed" } });

    yield* failImport({ importId, stage: "export", code: "exportInvalid", track: "messages" }).pipe(
      Effect.when(() => failed > 0),
    );
    return;
  }

  const active = yield* loadActiveImport(importId);

  if (Option.isNone(active) || !owesFollowUps(active.value)) return;

  const row = active.value;
  const totals = yield* reconcileImportTotals(importId);
  const { circles } = yield* scheduleImportFollowUps({ importId });
  const completed = yield* transitionTrack({
    importId,
    track: "messages",
    from: ["queued", "running"],
    to: "completed",
  });

  if (!completed) return;

  const now = yield* Clock.currentTimeMillis;
  const session = yield* importAnalyticsSession(row);

  yield* Option.match(Option.all([session, totals]), {
    onNone: () => Effect.void,
    onSome: ([analytics, { messages, threads }]) =>
      analytics.capture("slack_import_messages_completed", {
        import_id: importId,
        circles,
        messages,
        threads,
        window_days: row.windowDays,
        duration_ms: Math.max(0, now - (row.messagesStartedAt?.getTime() ?? now)),
        $insert_id: `slack-import-messages-completed-${importId}`,
      }),
  });
});

interface FailExportPartOptions {
  readonly partId: string;
  readonly code: SlackImportFailureCode;
}

export const failExportPart = Effect.fn("slackImport.failExportPart")(function* ({
  partId,
  code,
}: FailExportPartOptions) {
  const db = yield* PrismaService;

  yield* markPartFailed({ partId, code });

  const part = yield* db.slackImportExportPart.findUnique({
    where: { id: partId },
    select: { importId: true },
  });

  yield* Option.match(Option.fromNullable(part), {
    onNone: () => Effect.void,
    onSome: ({ importId }) => completeMessagesIfDone(importId),
  });
});

export const runSlackImportMessages = Effect.fn("slackImport.runMessages")(function* (
  partId: string,
) {
  const db = yield* PrismaService;
  const scheduling = yield* SlackImportScheduling;

  const part = Option.fromNullable(
    yield* db.slackImportExportPart.findUnique({ where: { id: partId } }),
  );

  if (Option.isNone(part)) return;

  const { importId } = part.value;
  const active = yield* loadActiveImport(importId);

  if (Option.isNone(active)) return;
  if (part.value.status === "imported") return yield* completeMessagesIfDone(importId);

  const slackImport = active.value;
  const gate = messagesGate(slackImport);

  if (gate === "stop") return;

  if (gate !== "proceed") {
    yield* Effect.annotateCurrentSpan({ "slack_import.messages.waiting": gate });

    return yield* scheduling.messages(partId, {
      delayMs: Duration.toMillis(SLACK_MESSAGES_EXTRAS_WAIT),
    });
  }

  const claimed = yield* db.slackImportExportPart.updateMany({
    where: { id: partId, status: { in: ["inspected", "importing"] } },
    data: { status: "importing" },
  });

  if (claimed.count === 0) return;

  const now = yield* Clock.currentTimeMillis;

  yield* transitionTrack({ importId, track: "messages", from: ["idle", "queued"], to: "running" });
  yield* db.slackImport.updateMany({
    where: { id: importId, messagesStartedAt: null },
    data: { messagesStartedAt: new Date(now) },
  });

  const window = yield* fixMessagesWindow({
    imported: slackImport,
    uploadedAt: part.value.uploadedAt,
  });
  const invalid = (error: unknown) =>
    markPartFailed({ partId, code: failureCodeFor(error) }).pipe(Effect.as(false));
  const imported = yield* Effect.scoped(
    Effect.gen(function* () {
      const { archive, manifest } = yield* openExportPart(part.value.objectKey);

      yield* importPart({
        slackImport,
        partId,
        channelCursor: part.value.channelCursor,
        archive,
        manifest,
        window,
      });
    }),
  ).pipe(
    Effect.as(true),
    Effect.catchTags({
      ZipOpenError: invalid,
      ZipEntryReadError: invalid,
      ZipEntryTooLargeError: invalid,
      ExportDecodeError: invalid,
      ExportManifestMissingError: invalid,
    }),
  );

  yield* Effect.when(
    Effect.gen(function* () {
      const finishedAt = yield* Clock.currentTimeMillis;

      yield* db.slackImportExportPart.update({
        where: { id: partId },
        data: { status: "imported", importedAt: new Date(finishedAt), channelCursor: null },
      });
      yield* Effect.unlessEffect(
        Effect.gen(function* () {
          yield* deleteExportObject(part.value.objectKey);
          yield* db.slackImportExportPart.update({
            where: { id: partId },
            data: { objectDeletedAt: new Date(finishedAt) },
          });
        }),
        keepsExport(importId),
      );
    }),
    () => imported,
  );
  yield* completeMessagesIfDone(importId);
});
