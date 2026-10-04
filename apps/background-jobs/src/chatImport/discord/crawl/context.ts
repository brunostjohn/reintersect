import type { DiscordConvertContext } from "@reintersect/discord-export";
import type { DiscordCrawlContext, PlacedDiscordChannel } from "#chatImport/discord/crawl/types";
import type { ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Discord } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { placedChannelsWhere } from "#chatImport/discord/crawl/progress";
import { fixMessagesWindow } from "#chatImport/exportArchive";

export const placedDiscordChannels = Effect.fn("chatImport.discord.placedChannels")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const channels = yield* db.chatImportChannel.findMany({
    where: placedChannelsWhere(importId),
    select: {
      sourceChannelId: true,
      name: true,
      kind: true,
      isPrivate: true,
      decision: true,
      foldSkipReason: true,
      pinnedMessageIds: true,
      historyCrawledAt: true,
      group: { select: { teamId: true } },
    },
    orderBy: { sourceChannelId: "asc" },
  });

  return Array.filterMap(channels, (channel) =>
    Option.map(
      Option.fromNullable(channel.group?.teamId),
      (teamId): PlacedDiscordChannel => ({
        sourceChannelId: channel.sourceChannelId,
        name: channel.name,
        kind: channel.kind,
        isPrivate: channel.isPrivate,
        teamId,
        pinnedMessageIds: channel.pinnedMessageIds,
        fold: channel.decision === "fold" && channel.foldSkipReason === null,
        crawled: channel.historyCrawledAt !== null,
      }),
    ),
  );
});

interface LoadDiscordCrawlContextOptions {
  readonly imported: ChatImportRow;
  readonly guildId: string;
}

export const loadDiscordCrawlContext = Effect.fn("chatImport.discord.loadCrawlContext")(function* ({
  imported,
  guildId,
}: LoadDiscordCrawlContextOptions) {
  const db = yield* PrismaService;
  const discord = yield* Discord;

  const importId = imported.id;
  const guild = yield* discord.guild(guildId);
  const window = yield* fixMessagesWindow({ imported, uploadedAt: null });
  const channels = yield* placedDiscordChannels(importId);
  const people = yield* db.chatImportPerson.findMany({
    where: { importId },
    select: { id: true, sourceUserId: true, displayName: true, matchedMemberId: true },
  });
  const allChannels = yield* db.chatImportChannel.findMany({
    where: { importId },
    select: { sourceChannelId: true, name: true, group: { select: { teamId: true } } },
  });
  const customEmoji = yield* db.customEmoji.findMany({
    where: { organizationId: imported.organizationId, deletedAt: null, activeName: { not: null } },
    select: { id: true, activeName: true },
  });
  const convert: DiscordConvertContext = {
    people: new Map(
      Array.map(people, (person) => [
        person.sourceUserId,
        person.matchedMemberId === null
          ? { displayName: person.displayName }
          : { displayName: person.displayName, memberId: person.matchedMemberId },
      ]),
    ),
    channels: new Map(
      Array.map(allChannels, (channel) => [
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
    roles: new Map(Array.map(guild.roles, ({ id, name }) => [id, name] as const)),
  };

  return {
    importId,
    organizationId: imported.organizationId,
    guildId,
    cdnBaseUrl: discord.cdnBaseUrl,
    window,
    channels,
    convert,
    authorIds: new Map(Array.map(people, ({ id, sourceUserId }) => [sourceUserId, id] as const)),
  } satisfies DiscordCrawlContext;
});
