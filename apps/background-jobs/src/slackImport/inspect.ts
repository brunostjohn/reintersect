import type { DayFile, ExportManifest } from "@reintersect/slack-export";
import type { SlackImportRow } from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import { computeWindow, dayFileMayOverlap, detectIntegrations } from "@reintersect/slack-export";
import { Array, Clock, Effect, Number, Option, pipe } from "effect";
import { upsertSnapshotChannels } from "#slackImport/channels";
import { openExportPart } from "#slackImport/exportArchive";
import { recordDetectedIntegrations } from "#slackImport/integrations";
import { failExportPart } from "#slackImport/messages";
import { upsertSnapshotPeople } from "#slackImport/people";
import { failureCodeFor, loadActiveImport, transitionTrack } from "#slackImport/runState";
import { SlackImportScheduling } from "#slackImport/scheduling";
import { refreshSnapshotCounts } from "#slackImport/snapshot";

const dateStart = (date: string) => new Date(`${date}T00:00:00.000Z`);

interface ChannelActivityOptions {
  readonly importId: string;
  readonly manifest: ExportManifest;
  readonly windowDays: 30 | 90;
  readonly nowMs: number;
}

const channelActivity = (
  dayFiles: ReadonlyArray<DayFile>,
  window: ReturnType<typeof computeWindow>,
) => ({
  activeDaysInWindow: Array.filter(dayFiles, (file) => dayFileMayOverlap(file.date, window)).length,
  newestMessageAt: Option.getOrNull(
    Option.map(Array.last(dayFiles), (file) => dateStart(file.date)),
  ),
});

const storeChannelActivity = Effect.fn("slackImport.storeChannelActivity")(function* ({
  importId,
  manifest,
  windowDays,
  nowMs,
}: ChannelActivityOptions) {
  const db = yield* PrismaService;
  const window = computeWindow({ newestDate: manifest.newestDate, fallbackMs: nowMs, windowDays });

  yield* Effect.forEach(
    manifest.channels,
    (channel) =>
      db.slackImportChannel.updateMany({
        where: { importId, slackChannelId: channel.slackChannelId },
        data: channelActivity(manifest.dayFilesByFolder.get(channel.name) ?? [], window),
      }),
    { concurrency: 4, discard: true },
  );
});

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
}

const storeManifest = Effect.fn("slackImport.storeExportManifest")(function* ({
  partId,
  imported,
  manifest,
}: StoreManifestOptions) {
  const db = yield* PrismaService;

  const importId = imported.id;
  const now = yield* Clock.currentTimeMillis;
  const dayFileCount = Number.sumAll(
    Array.map(Array.fromIterable(manifest.dayFilesByFolder.values()), (files) => files.length),
  );

  yield* upsertSnapshotChannels({ importId, channels: manifest.channels });
  yield* storeChannelActivity({
    importId,
    manifest,
    windowDays: imported.windowDays === 30 ? 30 : 90,
    nowMs: now,
  });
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

  const invalid = (error: unknown) =>
    failExportPart({ partId, code: failureCodeFor(error) }).pipe(Effect.as(Option.none()));
  const manifest = yield* Effect.scoped(openExportPart(part.value.objectKey)).pipe(
    Effect.map((opened) => Option.some(opened.manifest)),
    Effect.catchTags({
      ZipOpenError: invalid,
      ZipEntryReadError: invalid,
      ZipEntryTooLargeError: invalid,
      ExportDecodeError: invalid,
      ExportManifestMissingError: invalid,
    }),
  );

  if (Option.isNone(manifest)) return;

  if (isWorkspaceMismatch(imported, manifest.value)) {
    return yield* failExportPart({ partId, code: "exportWorkspaceMismatch" });
  }

  yield* storeManifest({ partId, imported, manifest: manifest.value });
  yield* completeExportSnapshot({ imported, manifest: manifest.value }).pipe(
    Effect.when(() => imported.source === "export" && imported.snapshotStatus !== "completed"),
  );

  const current = yield* loadActiveImport(imported.id);
  const confirmed = Option.exists(
    current,
    ({ circlesConfirmedAt, optionsConfirmedAt }) =>
      circlesConfirmedAt !== null && optionsConfirmedAt !== null,
  );

  yield* scheduling.messages(partId).pipe(Effect.when(() => confirmed));
});
