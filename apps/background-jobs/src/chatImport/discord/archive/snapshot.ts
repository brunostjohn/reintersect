import type { ZipArchive } from "@reintersect/chat-import/zip";
import type { DceArchive } from "@reintersect/discord-export";
import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { readDceChannel } from "@reintersect/discord-export";
import { Array, Effect, Option, Record } from "effect";
import { writeActivityEvidence } from "#chatImport/activityEvidence";
import { refreshSnapshotCounts, upsertSnapshotChannels } from "#chatImport/channels";
import { DISCORD_EXPORT_ENTRY_MAX_BYTES } from "#chatImport/discord/archive/constants";
import { archiveChannelActivity, archiveWindow } from "#chatImport/discord/archive/evidence";
import { archiveAssets, resolveArchiveAsset } from "#chatImport/discord/archive/open";
import {
  privateThreadSnapshots,
  withoutPrivateThreads,
} from "#chatImport/discord/archive/privateThreads";
import { recordDiscordIntegrations } from "#chatImport/discord/extras/integrations";
import { matchDiscordMembers } from "#chatImport/discord/snapshot/members";
import { upsertSnapshotPeople } from "#chatImport/people";
import { ChatImportScheduling } from "#chatImport/scheduling";

interface ActiveDays {
  readonly sourceChannelId: string;
  readonly activeDaysInWindow: number;
}

interface WriteActiveDaysOptions {
  readonly importId: string;
  readonly channels: ReadonlyArray<ActiveDays>;
}

const writeActiveDays = Effect.fn("chatImport.discord.writeActiveDays")(function* ({
  importId,
  channels,
}: WriteActiveDaysOptions) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(channels)) return;

  yield* db.$executeRaw(Prisma.sql`
    UPDATE "ChatImportChannel" AS c
    SET "activeDaysInWindow" = v.active_days_in_window,
      "updatedAt" = (now() AT TIME ZONE 'UTC')
    FROM unnest(
      ${Array.map(channels, ({ sourceChannelId }) => sourceChannelId)}::text[],
      ${Array.map(channels, ({ activeDaysInWindow }) => activeDaysInWindow)}::integer[]
    ) AS v(source_channel_id, active_days_in_window)
    WHERE c."importId" = ${importId} AND c."sourceChannelId" = v.source_channel_id
  `);
});

interface WriteArchiveSnapshotOptions {
  readonly imported: ChatImportRow;
  readonly archive: ZipArchive;
  readonly scan: DceArchive;
  readonly nowMs: number;
}

export const writeArchiveSnapshot = Effect.fn("chatImport.discord.writeArchiveSnapshot")(
  function* ({ imported, archive, scan, nowMs }: WriteArchiveSnapshotOptions) {
    const db = yield* PrismaService;
    const scheduling = yield* ChatImportScheduling;

    const importId = imported.id;
    const assets = archiveAssets(archive);
    const window = archiveWindow({
      newestMessageMs: scan.newestMessageMs,
      nowMs,
      windowDays: imported.windowDays,
    });
    const activity = yield* Effect.forEach(
      Array.map(scan.channels, withoutPrivateThreads),
      (channel) =>
        readDceChannel({ archive, channel, maxEntryBytes: DISCORD_EXPORT_ENTRY_MAX_BYTES }).pipe(
          Effect.map((read) => archiveChannelActivity({ channel, read, window })),
        ),
    );
    const privateThreads = privateThreadSnapshots(scan.channels, window);
    const emojiManifest = Record.fromEntries(
      Array.filterMap(scan.customEmoji, ({ name, imageUrl }) =>
        Option.map(
          Option.fromNullable(resolveArchiveAsset(assets, imageUrl)),
          (url) => [name, url] as const,
        ),
      ),
    );

    yield* db.chatImport.update({
      where: { id: importId },
      data: {
        sourceWorkspaceName: scan.guild.name,
        sourceWorkspaceIconUrl: resolveArchiveAsset(assets, scan.guild.iconUrl),
        customEmojiCount: Record.size(emojiManifest),
        private: { upsert: { create: { emojiManifest }, update: { emojiManifest } } },
      },
    });
    yield* db.chatImport.updateMany({
      where: { id: importId, sourceWorkspaceId: null },
      data: { sourceWorkspaceId: scan.guild.id },
    });
    yield* upsertSnapshotChannels({
      importId,
      channels: Array.map([...activity, ...privateThreads], ({ row }) => row),
    });
    yield* writeActivityEvidence({
      importId,
      evidence: Array.map([...activity, ...privateThreads], ({ evidence }) => evidence),
    });
    yield* recordDiscordIntegrations(importId);
    yield* writeActiveDays({
      importId,
      channels: Array.map(activity, ({ row, activeDaysInWindow }) => ({
        sourceChannelId: row.sourceChannelId,
        activeDaysInWindow,
      })),
    });
    yield* upsertSnapshotPeople({
      importId,
      organizationId: imported.organizationId,
      people: Array.map(scan.people, (person) => ({
        ...person,
        avatarUrl: resolveArchiveAsset(assets, person.avatarUrl),
      })),
    });
    yield* matchDiscordMembers(imported);
    yield* scheduling
      .memberSuggestions({ importId, run: `archive-${nowMs}` })
      .pipe(Effect.when(() => imported.peopleConfirmedAt === null));

    const counts = yield* refreshSnapshotCounts(importId);

    yield* Effect.annotateCurrentSpan({
      "chat_import.id": importId,
      "chat_import.channel_count": counts.channelCount,
      "chat_import.person_count": counts.personCount,
      "chat_import.discord.archive_messages": scan.messageCount,
      "chat_import.discord.archive_skipped_entries": scan.skippedEntries.length,
    });

    return counts;
  },
);
