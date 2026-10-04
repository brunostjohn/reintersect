import type { DayFile, ExportManifest, ImportWindow, ZipArchive } from "@reintersect/slack-export";
import type { ChannelActivityEvidence } from "#slackImport/activityEvidence";
import type { SlackImportRow } from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  computeWindow,
  dayFileMayOverlap,
  decodeDayFile,
  detectIntegrations,
} from "@reintersect/slack-export";
import { Array, Clock, Effect, Number, Option, pipe } from "effect";
import { exportEvidence, writeActivityEvidence } from "#slackImport/activityEvidence";
import { mergeChannelSharing, upsertSnapshotChannels } from "#slackImport/channels";
import { SLACK_EXPORT_DAY_FILE_MAX_BYTES } from "#slackImport/constants";
import { openExportPart } from "#slackImport/exportArchive";
import { recordDetectedIntegrations } from "#slackImport/integrations";
import { failExportPart, isReadyForMessages } from "#slackImport/messages";
import { upsertSnapshotPeople } from "#slackImport/people";
import { failureCodeFor, loadActiveImport, transitionTrack } from "#slackImport/runState";
import { SlackImportScheduling } from "#slackImport/scheduling";
import { recordSharedTeams } from "#slackImport/sharedTeams";
import { refreshSnapshotCounts } from "#slackImport/snapshot";
import { botUserIdsOf } from "#slackImport/snapshotMapping";

const EVIDENCE_DAY_FILES = 3;

const EVIDENCE_MESSAGES = 300;

const dateStart = (date: string) => new Date(`${date}T00:00:00.000Z`);

const channelActivity = (dayFiles: ReadonlyArray<DayFile>, window: ImportWindow) => ({
  activeDaysInWindow: Array.filter(dayFiles, (file) => dayFileMayOverlap(file.date, window)).length,
  newestMessageAt: Option.getOrNull(
    Option.map(Array.last(dayFiles), (file) => dateStart(file.date)),
  ),
});

interface ChannelActivityOptions {
  readonly importId: string;
  readonly manifest: ExportManifest;
  readonly window: ImportWindow;
}

const storeChannelActivity = Effect.fn("slackImport.storeChannelActivity")(function* ({
  importId,
  manifest,
  window,
}: ChannelActivityOptions) {
  const db = yield* PrismaService;

  const activity = Array.map(manifest.channels, (channel) => ({
    slackChannelId: channel.slackChannelId,
    ...channelActivity(manifest.dayFilesByFolder.get(channel.name) ?? [], window),
  }));

  yield* db.$executeRaw(Prisma.sql`
    UPDATE "SlackImportChannel" AS c
    SET "activeDaysInWindow" = v.active_days_in_window,
      "newestMessageAt" = v.newest_message_at::timestamp(3),
      "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM unnest(
      ${Array.map(activity, ({ slackChannelId }) => slackChannelId)}::text[],
      ${Array.map(activity, ({ activeDaysInWindow }) => activeDaysInWindow)}::integer[],
      ${Array.map(activity, ({ newestMessageAt }) => newestMessageAt?.toISOString() ?? null)}::text[]
    ) AS v(slack_channel_id, active_days_in_window, newest_message_at)
    WHERE c."importId" = ${importId} AND c."slackChannelId" = v.slack_channel_id
  `);
});

interface NewestMessagesOptions {
  readonly archive: ZipArchive;
  readonly dayFiles: ReadonlyArray<DayFile>;
  readonly window: ImportWindow;
}

const newestMessages = Effect.fn("slackImport.newestExportMessages")(function* ({
  archive,
  dayFiles,
  window,
}: NewestMessagesOptions) {
  const files = pipe(
    Array.filter(dayFiles, (file) => dayFileMayOverlap(file.date, window)),
    Array.takeRight(EVIDENCE_DAY_FILES),
    Array.reverse,
  );
  const perFile = yield* Effect.forEach(files, ({ entryName }) => {
    const skip = ({ _tag }: { readonly _tag: string }) =>
      Effect.logWarning("Skipped an unreadable Slack day file for activity", {
        entryName,
        cause: _tag,
      }).pipe(Effect.as([]));

    return archive.readEntry(entryName, { maxBytes: SLACK_EXPORT_DAY_FILE_MAX_BYTES }).pipe(
      Effect.flatMap((bytes) => decodeDayFile({ entryName, bytes })),
      Effect.map(({ messages }) => Array.reverse(messages)),
      Effect.catchTags({
        ZipEntryReadError: skip,
        ZipEntryTooLargeError: skip,
        ExportDecodeError: skip,
      }),
    );
  });

  return Array.take(Array.flatten(perFile), EVIDENCE_MESSAGES);
});

interface InspectExportOptions {
  readonly objectKey: string;
  readonly windowDays: number;
  readonly nowMs: number;
}

const inspectExport = Effect.fn("slackImport.inspectExport")(function* ({
  objectKey,
  windowDays,
  nowMs,
}: InspectExportOptions) {
  const { archive, manifest } = yield* openExportPart(objectKey);

  const window = computeWindow({
    newestDate: manifest.newestDate,
    fallbackMs: nowMs,
    windowDays: windowDays === 30 ? 30 : 90,
  });
  const botUserIds = botUserIdsOf(manifest.people);
  const evidence = yield* Effect.forEach(manifest.channels, ({ slackChannelId, name }) =>
    newestMessages({ archive, dayFiles: manifest.dayFilesByFolder.get(name) ?? [], window }).pipe(
      Effect.map((messages) =>
        exportEvidence({ slackChannelId, messages, botUserIds, windowStartMs: window.startMs }),
      ),
    ),
  );

  return { manifest, window, evidence };
}, Effect.scoped);

const isWorkspaceMismatch = (imported: SlackImportRow, manifest: ExportManifest) =>
  imported.slackTeamId !== null &&
  Array.isNonEmptyReadonlyArray(manifest.slackTeamIds) &&
  !Array.contains(manifest.slackTeamIds, imported.slackTeamId);

interface CompleteExportSnapshotOptions {
  readonly imported: SlackImportRow;
  readonly manifest: ExportManifest;
}

const completeExportSnapshot = Effect.fn("slackImport.completeExportSnapshot")(function* ({
  imported,
  manifest,
}: CompleteExportSnapshotOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* SlackImportScheduling;

  const importId = imported.id;

  yield* db.slackImport.updateMany({
    where: { id: importId, slackTeamId: null },
    data: { slackTeamId: Option.getOrNull(Array.head(manifest.slackTeamIds)) },
  });

  const completed = yield* transitionTrack({
    importId,
    track: "snapshot",
    from: ["idle", "queued", "running"],
    to: "completed",
  });

  if (!completed) return;

  yield* db.slackImport.updateMany({
    where: { id: importId, wizardStep: "connect" },
    data: { wizardStep: "circles" },
  });
  yield* transitionTrack({ importId, track: "proposal", from: ["idle"], to: "queued" });
  yield* scheduling.proposal({ importId, request: 0 });
  yield* scheduling.avatars(importId);
});

interface StoreExportExtrasOptions {
  readonly importId: string;
  readonly manifest: ExportManifest;
}

const storeExportExtras = Effect.fn("slackImport.storeExportExtras")(function* ({
  importId,
  manifest,
}: StoreExportExtrasOptions) {
  const db = yield* PrismaService;

  const { huddleTranscriptCount, groupDmCount } = manifest;
  const botNames = pipe(
    Array.filter(manifest.people, ({ isBot }) => isBot),
    Array.map(({ displayName }) => displayName),
  );

  yield* db.slackImport.updateMany({
    where: { id: importId, huddleTranscriptCount: { lt: huddleTranscriptCount } },
    data: { huddleTranscriptCount },
  });
  yield* db.slackImport.updateMany({
    where: { id: importId, groupDmCount: { lt: groupDmCount } },
    data: { groupDmCount },
  });
  yield* recordDetectedIntegrations({
    importId,
    detections: detectIntegrations({ botNames, integrationLogs: manifest.integrationLogs }),
  });
});

interface StoreManifestOptions {
  readonly partId: string;
  readonly imported: SlackImportRow;
  readonly manifest: ExportManifest;
  readonly window: ImportWindow;
  readonly evidence: ReadonlyArray<ChannelActivityEvidence>;
  readonly now: number;
}

const storeManifest = Effect.fn("slackImport.storeExportManifest")(function* ({
  partId,
  imported,
  manifest,
  window,
  evidence,
  now,
}: StoreManifestOptions) {
  const db = yield* PrismaService;

  const importId = imported.id;
  const dayFileCount = Number.sumAll(
    Array.map(Array.fromIterable(manifest.dayFilesByFolder.values()), (files) => files.length),
  );

  yield* upsertSnapshotChannels({
    importId,
    channels: Array.map(manifest.channels, (channel) => ({
      ...channel,
      membersUnknown: channel.memberCount === null,
    })),
  });
  yield* mergeChannelSharing({ importId, channels: manifest.channels });
  yield* recordSharedTeams({
    importId,
    teamIds: Array.flatMap(manifest.channels, ({ sharedWithTeamIds }) => sharedWithTeamIds),
  });
  yield* storeChannelActivity({ importId, manifest, window });
  yield* writeActivityEvidence({ importId, evidence });
  yield* upsertSnapshotPeople({
    importId,
    organizationId: imported.organizationId,
    people: manifest.people,
  });
  yield* refreshSnapshotCounts(importId);
  yield* storeExportExtras({ importId, manifest });
  yield* db.slackImportExportPart.update({
    where: { id: partId },
    data: {
      status: "inspected",
      inspectedAt: new Date(now),
      slackTeamId: Option.getOrNull(Array.head(manifest.slackTeamIds)),
      channelCount: manifest.channels.length,
      dayFileCount,
      newestMessageAt: Option.getOrNull(Option.map(manifest.newestDate, dateStart)),
    },
  });
  yield* Effect.annotateCurrentSpan({
    "slack_import.part.channels": manifest.channels.length,
    "slack_import.part.day_files": dayFileCount,
  });
});

export const runExportInspect = Effect.fn("slackImport.runExportInspect")(function* (
  partId: string,
) {
  const db = yield* PrismaService;
  const scheduling = yield* SlackImportScheduling;

  const part = Option.fromNullable(
    yield* db.slackImportExportPart.findUnique({ where: { id: partId } }),
  );

  if (Option.isNone(part)) return;

  const active = yield* loadActiveImport(part.value.importId);

  if (Option.isNone(active)) return;

  const imported = active.value;
  const claimed = yield* db.slackImportExportPart.updateMany({
    where: { id: partId, status: { in: ["uploaded", "inspecting"] } },
    data: { status: "inspecting" },
  });

  if (claimed.count === 0) return;

  const now = yield* Clock.currentTimeMillis;
  const invalid = (error: unknown) =>
    failExportPart({ partId, code: failureCodeFor(error) }).pipe(Effect.as(Option.none()));
  const inspected = yield* inspectExport({
    objectKey: part.value.objectKey,
    windowDays: imported.windowDays,
    nowMs: now,
  }).pipe(
    Effect.map(Option.some),
    Effect.catchTags({
      ZipOpenError: invalid,
      ZipEntryReadError: invalid,
      ZipEntryTooLargeError: invalid,
      ExportDecodeError: invalid,
      ExportManifestMissingError: invalid,
    }),
  );

  if (Option.isNone(inspected)) return;

  const { manifest } = inspected.value;

  if (isWorkspaceMismatch(imported, manifest)) {
    return yield* failExportPart({ partId, code: "exportWorkspaceMismatch" });
  }

  yield* storeManifest({ partId, imported, ...inspected.value, now });
  yield* completeExportSnapshot({ imported, manifest }).pipe(
    Effect.when(() => imported.source === "export" && imported.snapshotStatus !== "completed"),
  );

  const current = yield* loadActiveImport(imported.id);
  const ready = Option.exists(current, isReadyForMessages);

  yield* scheduling.messages(partId).pipe(Effect.when(() => ready));
});
