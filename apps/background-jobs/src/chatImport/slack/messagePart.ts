import type { ConvertContext, ImportWindow } from "@reintersect/chat-import";
import type { ZipArchive } from "@reintersect/chat-import/zip";
import type { ArchiveChannel } from "#chatImport/archiveWriter";
import type { DayFileImportContext } from "#chatImport/slack/dayFileImport";
import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import {
  dayFileMayOverlap,
  missingThreadParents,
  readExportManifest,
} from "@reintersect/slack-export";
import { Array, Effect, HashSet, Option, Order, pipe } from "effect";
import { importDayFile } from "#chatImport/slack/dayFileImport";
import { stageDirectMessages } from "#chatImport/slack/directMessages";
import { importFoldedHistory } from "#chatImport/slack/foldBots";
import { guardLiveFold } from "#chatImport/slack/foldLive";
import { importMissingThreadParents } from "#chatImport/slack/threadParents";

const loadMessagesContext = Effect.fn("chatImport.loadMessagesContext")(function* ({
  id: importId,
  organizationId,
}: ChatImportRow) {
  const db = yield* PrismaService;

  const people = yield* db.chatImportPerson.findMany({
    where: { importId },
    select: { id: true, sourceUserId: true, displayName: true, matchedMemberId: true },
  });
  const channels = yield* db.chatImportChannel.findMany({
    where: { importId },
    select: {
      sourceChannelId: true,
      name: true,
      decision: true,
      foldSkipReason: true,
      isArchived: true,
      newestMessageAt: true,
      pinnedMessageIds: true,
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
          sourceChannelId: channel.sourceChannelId,
          name: channel.name,
          teamId,
          pinnedMessageIds: channel.pinnedMessageIds,
          fold: channel.decision === "fold" && channel.foldSkipReason === null,
        }),
      ),
    ),
  );
  const ctx: ConvertContext = {
    people: new Map(
      Array.map(people, (person) => [
        person.sourceUserId,
        person.matchedMemberId === null
          ? { displayName: person.displayName }
          : { displayName: person.displayName, memberId: person.matchedMemberId },
      ]),
    ),
    channels: new Map(
      Array.map(channels, (channel) => [
        channel.sourceChannelId,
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
      Array.map(channels, ({ sourceChannelId, isArchived, newestMessageAt }) => [
        sourceChannelId,
        { isArchived, newestMessageAt },
      ]),
    ),
    authorIds: new Map(Array.map(people, ({ id, sourceUserId }) => [sourceUserId, id] as const)),
  };
});

const byFolder = Order.mapInput(Order.string, ({ name }: ArchiveChannel) => name);

interface ImportPartOptions {
  readonly chatImport: ChatImportRow;
  readonly partId: string;
  readonly channelCursor: string | null;
  readonly archive: ZipArchive;
  readonly window: ImportWindow;
}

export const importPart = Effect.fn("chatImport.importPart")(function* ({
  chatImport,
  partId,
  channelCursor,
  archive,
  window,
}: ImportPartOptions) {
  const db = yield* PrismaService;

  const manifest = yield* readExportManifest(archive);
  const { ctx, archiveChannels, authorIds, liveness } = yield* loadMessagesContext(chatImport);
  const remaining = pipe(
    Array.sort(archiveChannels, byFolder),
    Array.dropWhile(({ name }) =>
      Option.exists(Option.fromNullable(channelCursor), (cursor) =>
        Order.lessThanOrEqualTo(Order.string)(name, cursor),
      ),
    ),
  );

  yield* Effect.annotateCurrentSpan({
    "slack_import.part.channels": archiveChannels.length,
    "slack_import.part.channels_remaining": remaining.length,
  });
  yield* Effect.forEach(
    remaining,
    (listed) =>
      Effect.gen(function* () {
        const dayFiles = manifest.dayFilesByFolder.get(listed.name) ?? [];
        const channel = yield* guardLiveFold({
          chatImport,
          channel: listed,
          liveness,
          dayFiles,
          window,
        });
        const context: DayFileImportContext = {
          target: {
            importId: chatImport.id,
            organizationId: chatImport.organizationId,
            channel,
            authorIds,
          },
          archive,
          window,
          ctx,
        };

        if (channel.fold) return yield* importFoldedHistory({ context, dayFiles });

        const sourceThreadId = yield* Effect.reduce(
          Array.filter(dayFiles, (dayFile) => dayFileMayOverlap(dayFile.date, window)),
          HashSet.empty<string>(),
          (seen, dayFile) =>
            importDayFile(context, { dayFile }).pipe(
              Effect.map((drafts) =>
                HashSet.union(seen, missingThreadParents(drafts, new Set<string>())),
              ),
            ),
        );

        yield* importMissingThreadParents(context, { dayFiles, sourceThreadId });
      }).pipe(
        Effect.zipRight(
          db.chatImportExportPart.updateMany({
            where: { id: partId },
            data: { channelCursor: listed.name },
          }),
        ),
        Effect.annotateLogs({ sourceChannelId: listed.sourceChannelId }),
      ),
    { discard: true },
  );
  yield* stageDirectMessages({ importId: chatImport.id, archive, manifest, window, ctx });
});
