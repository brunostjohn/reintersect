import type { ConvertContext, ExportManifest, ImportWindow } from "@reintersect/slack-export";
import type { ArchiveChannel, DayFileImportContext } from "#slackImport/archiveWriter";
import type {
  SlackImportFailureCode,
  SlackImportRow,
  SlackImportTrackStatus,
} from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import {
  dayFileMayOverlap,
  missingThreadParents,
  type ZipArchive,
} from "@reintersect/slack-export";
import { Array, Clock, Duration, Effect, HashSet, Option } from "effect";
import { importDayFile } from "#slackImport/archiveWriter";
import { SLACK_MESSAGES_EXTRAS_WAIT } from "#slackImport/constants";
import { stageDirectMessages } from "#slackImport/directMessages";
import {
  deleteExportObject,
  fixMessagesWindow,
  markPartFailed,
  openExportPart,
} from "#slackImport/exportArchive";
import { startFileTrickle } from "#slackImport/fileTrickle";
import { importFoldedHistory } from "#slackImport/foldBots";
import { guardLiveFold } from "#slackImport/foldLive";
import {
  failImport,
  failureCodeFor,
  importAnalyticsSession,
  loadActiveImport,
  transitionTrack,
} from "#slackImport/runState";
import { SlackImportScheduling } from "#slackImport/scheduling";
import { importMissingThreadParents } from "#slackImport/threadParents";

const loadMessagesContext = Effect.fn("slackImport.loadMessagesContext")(function* ({
  id: importId,
  organizationId,
}: SlackImportRow) {
  const db = yield* PrismaService;

  const people = yield* db.slackImportPerson.findMany({
    where: { importId },
    select: { id: true, slackUserId: true, displayName: true, matchedMemberId: true },
  });
  const channels = yield* db.slackImportChannel.findMany({
    where: { importId },
    select: {
      slackChannelId: true,
      name: true,
      decision: true,
      foldSkipReason: true,
      isArchived: true,
      newestMessageAt: true,
      pinnedMessageTs: true,
      group: { select: { teamId: true, confirmed: true } },
    },
    orderBy: { name: "asc" },
  });
  const customEmoji = yield* db.customEmoji.findMany({
    where: { organizationId, deletedAt: null, activeName: { not: null } },
    select: { id: true, activeName: true },
  });
  const archiveChannels = Array.filterMap(channels, (channel) =>
    Option.fromNullable(channel.group?.teamId).pipe(
      Option.filter(() => channel.decision !== "skip" && channel.group?.confirmed === true),
      Option.map(
        (teamId): ArchiveChannel => ({
          slackChannelId: channel.slackChannelId,
          name: channel.name,
          teamId,
          pinnedMessageTs: channel.pinnedMessageTs,
          fold: channel.decision === "fold" && channel.foldSkipReason === null,
        }),
      ),
    ),
  );
  const ctx: ConvertContext = {
    people: new Map(
      Array.map(people, (person) => [
        person.slackUserId,
        person.matchedMemberId === null
          ? { displayName: person.displayName }
          : { displayName: person.displayName, memberId: person.matchedMemberId },
      ]),
    ),
    channels: new Map(
      Array.map(channels, (channel) => [
        channel.slackChannelId,
        channel.group?.teamId
          ? { name: channel.name, teamId: channel.group.teamId }
          : { name: channel.name },
      ]),
    ),
    customEmoji: new Map(
      Array.filterMap(customEmoji, ({ id, activeName }) =>
        Option.map(Option.fromNullable(activeName), (name) => [name, { id, name }] as const),
      ),
    ),
  };

  return {
    ctx,
    archiveChannels,
    liveness: new Map(
      Array.map(channels, ({ slackChannelId, isArchived, newestMessageAt }) => [
        slackChannelId,
        { isArchived, newestMessageAt },
      ]),
    ),
    authorIds: new Map(Array.map(people, ({ id, slackUserId }) => [slackUserId, id] as const)),
  };
});

interface ImportPartOptions {
  readonly imported: SlackImportRow;
  readonly archive: ZipArchive;
  readonly manifest: ExportManifest;
  readonly window: ImportWindow;
}

const importPart = Effect.fn("slackImport.importPart")(function* ({
  imported,
  archive,
  manifest,
  window,
}: ImportPartOptions) {
  const { ctx, archiveChannels, authorIds, liveness } = yield* loadMessagesContext(imported);

  yield* Effect.forEach(
    archiveChannels,
    (listed) =>
      Effect.gen(function* () {
        const dayFiles = manifest.dayFilesByFolder.get(listed.name) ?? [];
        const channel = yield* guardLiveFold({
          slackImport: imported,
          channel: listed,
          liveness,
          dayFiles,
          window,
        });
        const context: DayFileImportContext = {
          target: {
            importId: imported.id,
            organizationId: imported.organizationId,
            channel,
            authorIds,
          },
          archive,
          window,
          ctx,
        };

        if (channel.fold) return yield* importFoldedHistory({ context, dayFiles });

        const threadTs = yield* Effect.reduce(
          Array.filter(dayFiles, (dayFile) => dayFileMayOverlap(dayFile.date, window)),
          HashSet.empty<string>(),
          (seen, dayFile) =>
            importDayFile(context, { dayFile }).pipe(
              Effect.map((drafts) =>
                HashSet.union(seen, missingThreadParents(drafts, new Set<string>())),
              ),
            ),
        );

        yield* importMissingThreadParents(context, { dayFiles, threadTs });
      }).pipe(Effect.annotateLogs({ slackChannelId: listed.slackChannelId })),
    { discard: true },
  );
  yield* stageDirectMessages({ importId: imported.id, archive, manifest, window, ctx });
});

const PENDING_PART_STATUSES = [
  "reserved",
  "uploaded",
  "inspecting",
  "inspected",
  "importing",
] as const;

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
  const scheduling = yield* SlackImportScheduling;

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

  const completed = yield* transitionTrack({
    importId,
    track: "messages",
    from: ["queued", "running"],
    to: "completed",
  });

  if (!completed) return;

  const row = yield* db.slackImport.findUniqueOrThrow({ where: { id: importId } });
  const teams = yield* db.slackArchiveMessage.findMany({
    where: { importId },
    distinct: ["teamId"],
    select: { teamId: true },
  });
  const now = yield* Clock.currentTimeMillis;
  const session = yield* importAnalyticsSession(row);

  yield* Option.match(session, {
    onNone: () => Effect.void,
    onSome: (analytics) =>
      analytics.capture("slack_import_messages_completed", {
        import_id: importId,
        circles: teams.length,
        messages: row.messagesImported,
        threads: row.threadsImported,
        window_days: row.windowDays,
        duration_ms: Math.max(0, now - (row.messagesStartedAt?.getTime() ?? now)),
        $insert_id: `slack-import-messages-completed-${importId}`,
      }),
  });
  yield* db.slackImportGroup.updateMany({
    where: {
      importId,
      confirmed: true,
      teamId: { notIn: Array.map(teams, ({ teamId }) => teamId) },
      promotionCompletedAt: null,
    },
    data: { promotionCompletedAt: new Date(now) },
  });

  const folds = yield* db.slackImportChannel.findMany({
    where: {
      importId,
      decision: "fold",
      foldedPostId: null,
      foldSkipReason: null,
      group: { confirmed: true },
    },
    select: { slackChannelId: true },
    orderBy: { slackChannelId: "asc" },
  });

  yield* Effect.forEach(
    folds,
    ({ slackChannelId }) => scheduling.fold({ importId, channelId: slackChannelId }),
    { discard: true },
  );
  yield* Effect.forEach(teams, ({ teamId }) => scheduling.promote({ importId, teamId }), {
    discard: true,
  });
  yield* scheduling.materializeDms({ importId });
  yield* scheduling.scopeEmoji(importId);
  yield* scheduling.indexArchive({ importId });
  yield* startFileTrickle(importId);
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

const EXTRAS_UNSETTLED: ReadonlyArray<SlackImportTrackStatus> = ["queued", "running"];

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
  if (active.value.circlesConfirmedAt === null || active.value.optionsConfirmedAt === null) return;

  if (EXTRAS_UNSETTLED.includes(active.value.extrasStatus)) {
    yield* Effect.annotateCurrentSpan({ "slack_import.messages.waiting_for_extras": true });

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
    imported: active.value,
    uploadedAt: part.value.uploadedAt,
  });
  const invalid = (error: unknown) =>
    markPartFailed({ partId, code: failureCodeFor(error) }).pipe(Effect.as(false));
  const imported = yield* Effect.scoped(
    Effect.gen(function* () {
      const { archive, manifest } = yield* openExportPart(part.value.objectKey);

      yield* importPart({ imported: active.value, archive, manifest, window });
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
        data: { status: "imported", importedAt: new Date(finishedAt) },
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
