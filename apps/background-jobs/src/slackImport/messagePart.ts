import type { ConvertContext, ExportManifest, ImportWindow } from "@reintersect/slack-export";
import type { ArchiveChannel, DayFileImportContext } from "#slackImport/archiveWriter";
import type { SlackImportRow } from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import {
  dayFileMayOverlap,
  missingThreadParents,
  type ZipArchive,
} from "@reintersect/slack-export";
import { Array, Effect, HashSet, Option, Order, pipe } from "effect";
import { importDayFile } from "#slackImport/archiveWriter";
import { stageDirectMessages } from "#slackImport/directMessages";
import { importFoldedHistory } from "#slackImport/foldBots";
import { guardLiveFold } from "#slackImport/foldLive";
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

const byFolder = Order.mapInput(Order.string, ({ name }: ArchiveChannel) => name);

interface ImportPartOptions {
  readonly slackImport: SlackImportRow;
  readonly partId: string;
  readonly channelCursor: string | null;
  readonly archive: ZipArchive;
  readonly manifest: ExportManifest;
  readonly window: ImportWindow;
}

export const importPart = Effect.fn("slackImport.importPart")(function* ({
  slackImport,
  partId,
  channelCursor,
  archive,
  manifest,
  window,
}: ImportPartOptions) {
  const db = yield* PrismaService;

  const { ctx, archiveChannels, authorIds, liveness } = yield* loadMessagesContext(slackImport);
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
          slackImport,
          channel: listed,
          liveness,
          dayFiles,
          window,
        });
        const context: DayFileImportContext = {
          target: {
            importId: slackImport.id,
            organizationId: slackImport.organizationId,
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
      }).pipe(
        Effect.zipRight(
          db.slackImportExportPart.updateMany({
            where: { id: partId },
            data: { channelCursor: listed.name },
          }),
        ),
        Effect.annotateLogs({ slackChannelId: listed.slackChannelId }),
      ),
    { discard: true },
  );
  yield* stageDirectMessages({ importId: slackImport.id, archive, manifest, window, ctx });
});
