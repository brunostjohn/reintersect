import type {
  DiscordExportPartSource,
  InspectedExportPart,
} from "#chatImport/discord/archive/types";
import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { readDceArchive } from "@reintersect/discord-export";
import { Array, Clock, Effect, Option } from "effect";
import {
  DISCORD_EXPORT_ENTRY_MAX_BYTES,
  DISCORD_PENDING_INSPECTION,
  DISCORD_READABLE_PARTS,
} from "#chatImport/discord/archive/constants";
import { discordExportFailureCode } from "#chatImport/discord/archive/failure";
import { mergeInspectedParts } from "#chatImport/discord/archive/merge";
import { compositeArchive, openDiscordExportPart } from "#chatImport/discord/archive/open";
import { failExportPart, isReadyForMessages } from "#chatImport/messagesTrack";
import { loadActiveImport } from "#chatImport/runState";
import { ChatImportScheduling } from "#chatImport/scheduling";

interface GuildMismatchOptions {
  readonly imported: ChatImportRow;
  readonly partId: string;
  readonly guildId: string;
}

const isOtherGuild = Effect.fn("chatImport.discord.isOtherGuild")(function* ({
  imported,
  partId,
  guildId,
}: GuildMismatchOptions) {
  const db = yield* PrismaService;

  const parts = yield* db.chatImportExportPart.findMany({
    where: {
      importId: imported.id,
      id: { not: partId },
      status: { in: [...DISCORD_READABLE_PARTS] },
      sourceWorkspaceId: { not: null },
    },
    select: { sourceWorkspaceId: true },
  });
  const known = Array.filterMap(
    [imported.sourceWorkspaceId, ...Array.map(parts, ({ sourceWorkspaceId }) => sourceWorkspaceId)],
    Option.fromNullable,
  );

  return Array.some(known, (guild) => guild !== guildId);
});

interface InspectPartOptions {
  readonly imported: ChatImportRow;
  readonly part: DiscordExportPartSource;
  readonly nowMs: number;
}

const inspectPart = Effect.fn("chatImport.discord.inspectPart")(function* ({
  imported,
  part,
  nowMs,
}: InspectPartOptions) {
  const db = yield* PrismaService;

  const opened = yield* openDiscordExportPart(part);
  const archive = compositeArchive([opened]);
  const scan = yield* readDceArchive({ archive, maxEntryBytes: DISCORD_EXPORT_ENTRY_MAX_BYTES });

  yield* Effect.annotateCurrentSpan({
    "chat_import.part.channels": scan.channels.length,
    "chat_import.part.messages": scan.messageCount,
  });

  if (yield* isOtherGuild({ imported, partId: part.id, guildId: scan.guild.id })) {
    yield* failExportPart({ partId: part.id, code: "exportWorkspaceMismatch" });

    return Option.none<InspectedExportPart>();
  }

  yield* db.chatImportExportPart.update({
    where: { id: part.id },
    data: {
      status: "inspected",
      inspectedAt: new Date(nowMs),
      sourceWorkspaceId: scan.guild.id,
      channelCount: scan.channels.length,
      newestMessageAt: Option.getOrNull(
        Option.map(Option.fromNullable(scan.newestMessageMs), (ms) => new Date(ms)),
      ),
    },
  });

  return Option.some<InspectedExportPart>({ opened, archive, scan });
});

export const runDiscordExportInspect = Effect.fn("chatImport.discord.runExportInspect")(function* (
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
    where: { id: partId, status: { in: [...DISCORD_PENDING_INSPECTION] } },
    data: { status: "inspecting" },
  });
  const resumesMerge = part.value.status === "inspected" && imported.snapshotStatus !== "completed";

  if (claimed.count === 0 && !resumesMerge) return;

  const now = yield* Clock.currentTimeMillis;
  const invalid = (error: unknown) =>
    failExportPart({ partId, code: discordExportFailureCode(error) }).pipe(
      Effect.as(Option.none<InspectedExportPart>()),
    );
  const rendered = (error: unknown) =>
    Effect.logWarning("Rejected a Discord export written with rendered markdown", {
      partId,
      reason: "markdownRendered",
    }).pipe(
      Effect.zipRight(
        Effect.annotateCurrentSpan("chat_import.discord.export_rejected", "markdown"),
      ),
      Effect.zipRight(invalid(error)),
    );

  yield* Effect.gen(function* () {
    const current = yield* Effect.if(claimed.count > 0, {
      onTrue: () =>
        inspectPart({ imported, part: part.value, nowMs: now }).pipe(
          Effect.catchTags({
            ZipOpenError: invalid,
            ZipEntryReadError: invalid,
            ZipEntryTooLargeError: invalid,
            DceExportMissingError: invalid,
            DceMarkdownRenderedError: rendered,
          }),
        ),
      onFalse: () => Effect.succeedNone,
    });

    yield* mergeInspectedParts({ importId: imported.id, current, nowMs: now });
  }).pipe(Effect.scoped);

  const settled = Option.fromNullable(
    yield* db.chatImportExportPart.findUnique({ where: { id: partId }, select: { status: true } }),
  );
  const ready = Option.exists(yield* loadActiveImport(imported.id), isReadyForMessages);
  const inspected = Option.exists(settled, ({ status }) => status === "inspected");

  yield* scheduling.messages(partId).pipe(Effect.when(() => ready && inspected));
});
