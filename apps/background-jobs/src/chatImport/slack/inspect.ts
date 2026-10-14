import type { ImportWindow } from "@reintersect/chat-import";
import type { ZipArchive } from "@reintersect/chat-import/zip";
import type { DayFile, ExportManifest } from "@reintersect/slack-export";
import type { ChannelKindEvidenceRow } from "#chatImport/channelKind/evidence";
import type { ChannelActivityEvidence } from "#chatImport/slack/activityEvidence";
import type { ChatImportRow } from "#chatImport/types";
import { computeWindow } from "@reintersect/chat-import";
import { channelShape } from "@reintersect/chat-import/channelKind";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  dayFileMayOverlap,
  decodeDayFile,
  detectIntegrations,
  readExportManifest,
  slackShapeMessages,
} from "@reintersect/slack-export";
import { Array, Clock, Effect, Number, Option, pipe } from "effect";
import { writeKindEvidence } from "#chatImport/channelKind/evidence";
import {
  mergeChannelSharing,
  refreshSnapshotCounts,
  upsertSnapshotChannels,
} from "#chatImport/channels";
import { chatModeFlag } from "#chatImport/chatMode";
import { SLACK_EXPORT_DAY_FILE_MAX_BYTES } from "#chatImport/constants";
import { openExportPart } from "#chatImport/exportArchive";
import { failExportPart, isReadyForMessages } from "#chatImport/messagesTrack";
import { upsertSnapshotPeople } from "#chatImport/people";
import { failureCodeFor, loadActiveImport, transitionTrack } from "#chatImport/runState";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { exportEvidence, writeActivityEvidence } from "#chatImport/slack/activityEvidence";
import { recordDetectedIntegrations } from "#chatImport/slack/integrations";
import { recordSharedTeams } from "#chatImport/slack/sharedTeams";
import { botUserIdsOf } from "#chatImport/slack/snapshotMapping";

const EVIDENCE_DAY_FILES = 3;

const EVIDENCE_MESSAGES = 300;

const KIND_EVIDENCE_DAY_FILES = 45;

type DayMessage = Parameters<typeof slackShapeMessages>[0][number];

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

const storeChannelActivity = Effect.fn("chatImport.storeChannelActivity")(function* ({
  importId,
  manifest,
  window,
}: ChannelActivityOptions) {
  const db = yield* PrismaService;

  const activity = Array.map(manifest.channels, (channel) => ({
    sourceChannelId: channel.sourceChannelId,
    ...channelActivity(manifest.dayFilesByFolder.get(channel.name) ?? [], window),
  }));

  yield* db.$executeRaw(Prisma.sql`
    UPDATE "ChatImportChannel" AS c
    SET "activeDaysInWindow" = v.active_days_in_window,
      "newestMessageAt" = v.newest_message_at::timestamp(3),
      "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM unnest(
      ${Array.map(activity, ({ sourceChannelId }) => sourceChannelId)}::text[],
      ${Array.map(activity, ({ activeDaysInWindow }) => activeDaysInWindow)}::integer[],
      ${Array.map(activity, ({ newestMessageAt }) => newestMessageAt?.toISOString() ?? null)}::text[]
    ) AS v(slack_channel_id, active_days_in_window, newest_message_at)
    WHERE c."importId" = ${importId} AND c."sourceChannelId" = v.slack_channel_id
  `);
});

interface NewestMessagesOptions {
  readonly archive: ZipArchive;
  readonly dayFiles: ReadonlyArray<DayFile>;
  readonly window: ImportWindow;
}

interface ReadDayMessagesOptions {
  readonly archive: ZipArchive;
  readonly entryName: string;
}

const readDayMessages = ({ archive, entryName }: ReadDayMessagesOptions) => {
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
};

const newestMessages = Effect.fn("chatImport.newestExportMessages")(function* ({
  archive,
  dayFiles,
  window,
}: NewestMessagesOptions) {
  const files = pipe(
    Array.filter(dayFiles, (file) => dayFileMayOverlap(file.date, window)),
    Array.takeRight(EVIDENCE_DAY_FILES),
    Array.reverse,
  );
  const perFile = yield* Effect.forEach(files, ({ entryName }) =>
    readDayMessages({ archive, entryName }),
  );

  return Array.take(Array.flatten(perFile), EVIDENCE_MESSAGES);
});

const kindSample = Effect.fn("chatImport.exportKindSample")(function* ({
  archive,
  dayFiles,
  window,
}: NewestMessagesOptions) {
  const files = pipe(
    Array.filter(dayFiles, (file) => dayFileMayOverlap(file.date, window)),
    Array.takeRight(KIND_EVIDENCE_DAY_FILES),
    Array.reverse,
  );
  const { messages } = yield* Effect.iterate(
    { remaining: files, messages: Array.empty<DayMessage>() },
    {
      while: ({ remaining, messages: read }) =>
        Array.isNonEmptyReadonlyArray(remaining) && read.length < EVIDENCE_MESSAGES,
      body: ({ remaining, messages: read }) =>
        Effect.map(
          Effect.transposeMapOption(Array.head(remaining), ({ entryName }) =>
            readDayMessages({ archive, entryName }),
          ),
          (day) => ({
            remaining: Array.drop(remaining, 1),
            messages: [...read, ...Option.getOrElse(day, () => [])],
          }),
        ),
    },
  );

  return Array.take(messages, EVIDENCE_MESSAGES);
});

interface InspectExportOptions {
  readonly objectKey: string;
  readonly windowDays: number;
  readonly nowMs: number;
  readonly chat: boolean;
}

const inspectExport = Effect.fn("chatImport.inspectExport")(function* ({
  objectKey,
  windowDays,
  nowMs,
  chat,
}: InspectExportOptions) {
  const archive = yield* openExportPart(objectKey);
  const manifest = yield* readExportManifest(archive);

  const window = computeWindow({
    newestDate: manifest.newestDate,
    fallbackMs: nowMs,
    windowDays: windowDays === 30 ? 30 : 90,
  });
  const botUserIds = botUserIdsOf(manifest.people);
  const evidence = yield* Effect.forEach(manifest.channels, ({ sourceChannelId, name }) =>
    newestMessages({ archive, dayFiles: manifest.dayFilesByFolder.get(name) ?? [], window }).pipe(
      Effect.map((messages) =>
        exportEvidence({ sourceChannelId, messages, botUserIds, windowStartMs: window.startMs }),
      ),
    ),
  );

  const kindEvidence = yield* Effect.forEach(
    chat ? manifest.channels : [],
    ({ sourceChannelId, name, postingRestricted }) =>
      kindSample({ archive, dayFiles: manifest.dayFilesByFolder.get(name) ?? [], window }).pipe(
        Effect.map(
          (messages): ChannelKindEvidenceRow => ({
            sourceChannelId,
            postingRestricted: postingRestricted ?? null,
            shape: channelShape(slackShapeMessages(messages)),
          }),
        ),
      ),
  );

  return { manifest, window, evidence, kindEvidence };
}, Effect.scoped);

const isWorkspaceMismatch = (imported: ChatImportRow, manifest: ExportManifest) =>
  imported.sourceWorkspaceId !== null &&
  Array.isNonEmptyReadonlyArray(manifest.sourceWorkspaceIds) &&
  !Array.contains(manifest.sourceWorkspaceIds, imported.sourceWorkspaceId);

interface CompleteExportSnapshotOptions {
  readonly imported: ChatImportRow;
  readonly manifest: ExportManifest;
}

const completeExportSnapshot = Effect.fn("chatImport.completeExportSnapshot")(function* ({
  imported,
  manifest,
}: CompleteExportSnapshotOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const importId = imported.id;

  yield* db.chatImport.updateMany({
    where: { id: importId, sourceWorkspaceId: null },
    data: { sourceWorkspaceId: Option.getOrNull(Array.head(manifest.sourceWorkspaceIds)) },
  });

  const completed = yield* transitionTrack({
    importId,
    track: "snapshot",
    from: ["idle", "queued", "running"],
    to: "completed",
  });

  if (!completed) return;

  yield* db.chatImport.updateMany({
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

const storeExportExtras = Effect.fn("chatImport.storeExportExtras")(function* ({
  importId,
  manifest,
}: StoreExportExtrasOptions) {
  const db = yield* PrismaService;

  const { huddleTranscriptCount, groupDmCount } = manifest;
  const botNames = pipe(
    Array.filter(manifest.people, ({ isBot }) => isBot),
    Array.map(({ displayName }) => displayName),
  );

  yield* db.chatImport.updateMany({
    where: { id: importId, huddleTranscriptCount: { lt: huddleTranscriptCount } },
    data: { huddleTranscriptCount },
  });
  yield* db.chatImport.updateMany({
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
  readonly imported: ChatImportRow;
  readonly manifest: ExportManifest;
  readonly window: ImportWindow;
  readonly evidence: ReadonlyArray<ChannelActivityEvidence>;
  readonly kindEvidence: ReadonlyArray<ChannelKindEvidenceRow>;
  readonly now: number;
}

const storeManifest = Effect.fn("chatImport.storeExportManifest")(function* ({
  partId,
  imported,
  manifest,
  window,
  evidence,
  kindEvidence,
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
  yield* writeKindEvidence({ importId, evidence: kindEvidence });
  yield* upsertSnapshotPeople({
    importId,
    organizationId: imported.organizationId,
    people: manifest.people,
  });
  yield* refreshSnapshotCounts(importId);
  yield* storeExportExtras({ importId, manifest });
  yield* db.chatImportExportPart.update({
    where: { id: partId },
    data: {
      status: "inspected",
      inspectedAt: new Date(now),
      sourceWorkspaceId: Option.getOrNull(Array.head(manifest.sourceWorkspaceIds)),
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

export const runExportInspect = Effect.fn("chatImport.runExportInspect")(function* (
  partId: string,
) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const part = Option.fromNullable(
    yield* db.chatImportExportPart.findUnique({ where: { id: partId } }),
  );

  if (Option.isNone(part)) return;

  const active = yield* loadActiveImport(part.value.importId);

  if (Option.isNone(active)) return;

  const imported = active.value;
  const claimed = yield* db.chatImportExportPart.updateMany({
    where: { id: partId, status: { in: ["uploaded", "inspecting"] } },
    data: { status: "inspecting" },
  });

  if (claimed.count === 0) return;

  const now = yield* Clock.currentTimeMillis;
  const chat = yield* chatModeFlag(imported.organizationId);
  const invalid = (error: unknown) =>
    failExportPart({ partId, code: failureCodeFor(error) }).pipe(Effect.as(Option.none()));
  const inspected = yield* inspectExport({
    objectKey: part.value.objectKey,
    windowDays: imported.windowDays,
    nowMs: now,
    chat,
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
  yield* scheduling
    .memberSuggestions({ importId: imported.id, run: `part-${partId}` })
    .pipe(Effect.when(() => imported.source === "export" && imported.peopleConfirmedAt === null));

  const current = yield* loadActiveImport(imported.id);
  const ready = Option.exists(current, isReadyForMessages);

  yield* scheduling.messages(partId).pipe(Effect.when(() => ready));
});
