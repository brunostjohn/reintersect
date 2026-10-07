import type { ConnectChatChannelKind } from "@reintersect/database/generatedClient";
import type { DiscordRequestError } from "@reintersect/effect/errors";
import type { DiscordChannelPermission } from "@reintersect/effect/schema";
import type { DiscordChannel, DiscordMember } from "@reintersect/effect/services";
import type {
  ClassifiedDiscordChannel,
  DiscordGuildAccess,
  DiscordGuildMemberAccess,
} from "./types";
import { ConnectDiscordInstallationRevokedError } from "@reintersect/effect/errors";
import { DiscordChannelPermissionSchema } from "@reintersect/effect/schema";
import {
  computeChannelPermissions,
  DiscordApi,
  DiscordConnect,
  hasPermissions,
} from "@reintersect/effect/services";
import { Array, Effect, Option, pipe } from "effect";

const { ChannelFlags, ChannelType, PermissionFlagsBits } = DiscordApi;

const CHANNEL_KINDS: ReadonlyMap<number, ConnectChatChannelKind> = new Map([
  [ChannelType.GuildText, "text"],
  [ChannelType.GuildAnnouncement, "announcement"],
  [ChannelType.GuildForum, "forum"],
  [ChannelType.GuildMedia, "media"],
]);

const FORUM_LIKE_KINDS: ReadonlyArray<ConnectChatChannelKind> = ["forum", "media"];

const NOT_NEEDED_IN_FORUMS: ReadonlyArray<DiscordChannelPermission> = [
  "CreatePublicThreads",
  "PinMessages",
];

export const isForumLikeKind = (kind: ConnectChatChannelKind) =>
  Array.contains(FORUM_LIKE_KINDS, kind);

const requiredPermissions = (kind: ConnectChatChannelKind) =>
  Array.filter(
    DiscordChannelPermissionSchema.literals,
    (permission) => !(isForumLikeKind(kind) && Array.contains(NOT_NEEDED_IN_FORUMS, permission)),
  );

// biome-ignore lint/suspicious/noBitwiseOperators: Discord channel flags are a bitfield
const hasFlag = (flags: number, flag: number) => (flags & flag) === flag;

const isCategory = ({ type }: DiscordChannel) => type === ChannelType.GuildCategory;

export const discordCategories = (channels: ReadonlyArray<DiscordChannel>) =>
  Array.filter(channels, isCategory);

export interface ClassifyDiscordChannelOptions {
  readonly access: DiscordGuildAccess;
  readonly channel: DiscordChannel;
}

interface ChannelPermissionsOptions extends ClassifyDiscordChannelOptions {
  readonly member: DiscordGuildMemberAccess;
}

const channelPermissions = ({ access, channel, member }: ChannelPermissionsOptions) =>
  computeChannelPermissions({
    guildId: access.guildId,
    ownerId: access.ownerId,
    roles: access.roles,
    member,
    overwrites: channel.permissionOverwrites,
  });

const installerCanView = ({ access, channel }: ClassifyDiscordChannelOptions) =>
  Option.exists(access.installer, (member) =>
    hasPermissions(
      channelPermissions({ access, channel, member }),
      PermissionFlagsBits.ViewChannel,
    ),
  );

const everyoneOnly = (guildId: string) => ({ userId: guildId, roleIds: [] });

const isPrivateDiscordChannel = ({ access, channel }: ClassifyDiscordChannelOptions) =>
  !hasPermissions(
    channelPermissions({ access, channel, member: everyoneOnly(access.guildId) }),
    PermissionFlagsBits.ViewChannel,
  );

export const classifyDiscordChannel = ({ access, channel }: ClassifyDiscordChannelOptions) =>
  pipe(
    Option.fromNullable(CHANNEL_KINDS.get(channel.type)),
    Option.filter(() => !hasFlag(channel.flags, ChannelFlags.ChannelObfuscated)),
    Option.filter(() => installerCanView({ access, channel })),
    Option.map((kind) => ({
      kind,
      granted: channelPermissions({ access, channel, member: access.bot }),
    })),
    Option.filter(({ granted }) => hasPermissions(granted, PermissionFlagsBits.ViewChannel)),
    Option.map(
      ({ kind, granted }): ClassifiedDiscordChannel => ({
        id: channel.id,
        name: Option.getOrElse(channel.name, () => channel.id),
        kind,
        private: isPrivateDiscordChannel({ access, channel }),
        missing: Array.filter(
          requiredPermissions(kind),
          (permission) => !hasPermissions(granted, PermissionFlagsBits[permission]),
        ),
        requireTag: isForumLikeKind(kind) && hasFlag(channel.flags, ChannelFlags.RequireTag),
        tags: Array.map(channel.availableTags, ({ id, name, moderated }) => ({
          id,
          name,
          moderated,
        })),
        categoryId: channel.parentId,
        position: channel.position,
      }),
    ),
  );

const failWhenBotRemoved = (error: DiscordRequestError) =>
  Effect.fail(
    error.reason === "notFound" || error.reason === "forbidden"
      ? new ConnectDiscordInstallationRevokedError()
      : error,
  );

const memberAccess = ({ user, roles }: DiscordMember): DiscordGuildMemberAccess => ({
  userId: user.id,
  roleIds: roles,
});

const absentWhenNotMember = (error: DiscordRequestError) =>
  error.reason === "notFound" ? Effect.succeedNone : Effect.fail(error);

export interface LoadDiscordGuildAccessOptions {
  readonly guildId: string;
  readonly installerUserId: string;
}

export const loadDiscordGuildAccess = Effect.fn("connect.discord.loadGuildAccess")(function* ({
  guildId,
  installerUserId,
}: LoadDiscordGuildAccessOptions) {
  const discord = yield* DiscordConnect;

  const { guild, bot } = yield* Effect.all(
    { guild: discord.guild(guildId), bot: discord.currentMember(guildId) },
    { concurrency: "unbounded" },
  ).pipe(Effect.catchTag("DiscordRequestError", failWhenBotRemoved));
  const installer = yield* discord
    .guildMember(guildId, installerUserId)
    .pipe(Effect.map(Option.some), Effect.catchTag("DiscordRequestError", absentWhenNotMember));

  return {
    guildId,
    ownerId: guild.ownerId,
    roles: guild.roles,
    bot: memberAccess(bot),
    installer: Option.map(installer, memberAccess),
  } satisfies DiscordGuildAccess;
});
