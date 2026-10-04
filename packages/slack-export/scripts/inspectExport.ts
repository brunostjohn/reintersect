import type {
  ArchiveMessageDraft,
  ChatImportHistoryWindowDays,
  ConvertContext,
  ImportWindow,
  SnapshotChannel,
} from "@reintersect/chat-import";
import type { ZipArchive } from "@reintersect/chat-import/zip";
import type { SlackExportMessage } from "#schema";
import type { DayFile } from "#types";
import { NodeContext } from "@effect/platform-node";
import { CHAT_IMPORT_HISTORY_WINDOW_DAYS, computeWindow } from "@reintersect/chat-import";
import { openZipArchive } from "@reintersect/chat-import/zip";
import { Array, Effect, Option, Record } from "effect";
import {
  classifyMessage,
  dayFileMayOverlap,
  decodeDayFile,
  extractFileRefs,
  missingThreadParents,
  prepareDayFile,
  readExportManifest,
  skipReasonFor,
} from "#index";

const DAY_FILE_MAX_BYTES = 64 * 1024 * 1024;
const FILE_MAX_BYTES = 100 * 1024 * 1024;

interface ChannelSummary {
  readonly messages: number;
  readonly threads: number;
  readonly replies: number;
}

const windowFor = (
  argument: string | undefined,
  newestDate: Option.Option<string>,
): ImportWindow =>
  argument === "all"
    ? { startMs: 0, endMs: Date.now(), windowDays: 90 }
    : computeWindow({
        newestDate,
        fallbackMs: Date.now(),
        windowDays: Array.contains(CHAT_IMPORT_HISTORY_WINDOW_DAYS, Number(argument))
          ? (Number(argument) as ChatImportHistoryWindowDays)
          : 90,
      });

const channelSummary = (drafts: ReadonlyArray<ArchiveMessageDraft>): ChannelSummary => ({
  messages: drafts.length,
  threads: Array.filter(drafts, (draft) => draft.kind === "threadParent").length,
  replies: Array.filter(
    drafts,
    (draft) => draft.kind === "threadReply" || draft.kind === "broadcast",
  ).length,
});

interface Totals {
  dayFiles: number;
  dayFilesInWindow: number;
  invalidMessages: number;
  rawMessages: number;
  dropped: number;
  kept: number;
  withoutContent: number;
  unknownAuthors: number;
  files: number;
  filesSkipped: Record<string, number>;
  reactions: number;
  missingParents: number;
}

interface InspectChannelOptions {
  readonly archive: ZipArchive;
  readonly channel: SnapshotChannel;
  readonly dayFiles: ReadonlyArray<DayFile>;
  readonly window: ImportWindow;
  readonly ctx: ConvertContext;
  readonly totals: Totals;
}

const countMessage = (message: SlackExportMessage, totals: Totals) => {
  if (Option.isNone(classifyMessage(message))) totals.dropped += 1;
  totals.reactions += (message.reactions ?? []).length;

  for (const ref of extractFileRefs(message)) {
    totals.files += 1;
    Option.map(skipReasonFor(ref, { maxBytes: FILE_MAX_BYTES }), (reason) => {
      totals.filesSkipped[reason] = (totals.filesSkipped[reason] ?? 0) + 1;
    });
  }
};

const inspectChannel = Effect.fn("slackExport.inspectChannel")(function* ({
  archive,
  channel,
  dayFiles,
  window,
  ctx,
  totals,
}: InspectChannelOptions) {
  const seen = new Set<string>();
  const drafts: Array<ArchiveMessageDraft> = [];

  for (const day of dayFiles) {
    totals.dayFiles += 1;

    if (!dayFileMayOverlap(day.date, window)) continue;

    totals.dayFilesInWindow += 1;
    const bytes = yield* archive.readEntry(day.entryName, { maxBytes: DAY_FILE_MAX_BYTES });
    const decoded = yield* decodeDayFile({ entryName: day.entryName, bytes });
    totals.invalidMessages += decoded.invalidCount;
    totals.rawMessages += decoded.messages.length;

    for (const message of decoded.messages) {
      seen.add(message.ts);
      countMessage(message, totals);
    }

    const prepared = yield* prepareDayFile({
      importId: "inspect",
      channel: { sourceChannelId: channel.sourceChannelId, name: channel.name },
      messages: decoded.messages,
      window,
      ctx,
    });
    totals.unknownAuthors += prepared.unknownAuthors.length;
    totals.kept += prepared.drafts.length;
    totals.withoutContent += Array.filter(
      prepared.drafts,
      (draft) => draft.content === null,
    ).length;
    drafts.push(...prepared.drafts);
  }

  totals.missingParents += missingThreadParents(drafts, seen).length;

  return channelSummary(drafts);
});

const inspect = Effect.fn("slackExport.inspect")(function* (
  zipPath: string,
  windowArgument?: string,
) {
  const archive = yield* openZipArchive(zipPath);
  const manifest = yield* readExportManifest(archive);
  const window = windowFor(windowArgument, manifest.newestDate);
  const ctx: ConvertContext = {
    people: new Map(
      manifest.people.map((person) => [person.sourceUserId, { displayName: person.displayName }]),
    ),
    channels: new Map(
      manifest.channels.map((channel) => [channel.sourceChannelId, { name: channel.name }]),
    ),
  };
  const perChannel: Record<string, ChannelSummary> = {};
  const totals: Totals = {
    dayFiles: 0,
    dayFilesInWindow: 0,
    invalidMessages: 0,
    rawMessages: 0,
    dropped: 0,
    kept: 0,
    withoutContent: 0,
    unknownAuthors: 0,
    files: 0,
    filesSkipped: {},
    reactions: 0,
    missingParents: 0,
  };

  for (const [folder, dayFiles] of manifest.dayFilesByFolder) {
    const channel = Array.findFirst(manifest.channels, (candidate) => candidate.name === folder);

    if (Option.isNone(channel)) continue;

    perChannel[folder] = yield* inspectChannel({
      archive,
      channel: channel.value,
      dayFiles,
      window,
      ctx,
      totals,
    });
  }

  return {
    channels: manifest.channels.length,
    general: Array.filterMap(manifest.channels, (channel) =>
      channel.isGeneral ? Option.some(channel.name) : Option.none(),
    ),
    archived: Array.filter(manifest.channels, (channel) => channel.isArchived).length,
    people: manifest.people.length,
    bots: Array.filter(manifest.people, (person) => person.isBot).length,
    deleted: Array.filter(manifest.people, (person) => person.isDeleted).length,
    newestDate: Option.getOrNull(manifest.newestDate),
    window: {
      start: new Date(window.startMs).toISOString(),
      end: new Date(window.endMs).toISOString(),
    },
    ...totals,
    perChannel: Record.fromEntries(Object.entries(perChannel)),
  };
});

const [zipArgument, windowSelection] = process.argv.slice(2);

if (zipArgument === undefined) {
  console.error("usage: bun scripts/inspectExport.ts <export.zip> [30|90|all]");
  process.exit(2);
}

const summary = await Effect.runPromise(
  inspect(zipArgument, windowSelection).pipe(Effect.scoped, Effect.provide(NodeContext.layer)),
);

console.log(JSON.stringify(summary, null, 2));
