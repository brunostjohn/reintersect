/** biome-ignore-all lint/suspicious/noBitwiseOperators: Discord permissions and intents are bitfields */

import type { DiscordChannelPermissionsOptions } from "./types";
import { GatewayIntentBits, OverwriteType, PermissionFlagsBits } from "discord-api-types/v10";
import { Array, Option, pipe } from "effect";
import { fromString } from "effect/BigInt";

type PermissionOverwrites = DiscordChannelPermissionsOptions["overwrites"];

export const CONNECT_BOT_PERMISSIONS =
  PermissionFlagsBits.ViewChannel |
  PermissionFlagsBits.SendMessages |
  PermissionFlagsBits.SendMessagesInThreads |
  PermissionFlagsBits.CreatePublicThreads |
  PermissionFlagsBits.ReadMessageHistory |
  PermissionFlagsBits.AddReactions |
  PermissionFlagsBits.ManageWebhooks |
  PermissionFlagsBits.EmbedLinks |
  PermissionFlagsBits.PinMessages;

export const CONNECT_GATEWAY_INTENTS =
  GatewayIntentBits.Guilds |
  GatewayIntentBits.GuildMembers |
  GatewayIntentBits.GuildWebhooks |
  GatewayIntentBits.GuildMessages |
  GatewayIntentBits.GuildMessageReactions |
  GatewayIntentBits.MessageContent;

const union = (left: bigint, right: bigint) => left | right;

export const ALL_DISCORD_PERMISSIONS = Array.reduce(Object.values(PermissionFlagsBits), 0n, union);

const bits = (value: string) => Option.getOrElse(fromString(value), () => 0n);

const applyOverwrites = (permissions: bigint, overwrites: PermissionOverwrites) => {
  const denied = Array.reduce(
    Array.map(overwrites, ({ deny }) => bits(deny)),
    0n,
    union,
  );
  const allowed = Array.reduce(
    Array.map(overwrites, ({ allow }) => bits(allow)),
    0n,
    union,
  );

  return (permissions & ~denied) | allowed;
};

export const hasPermissions = (permissions: bigint, required: bigint) =>
  (permissions & required) === required;

export const computeChannelPermissions = ({
  guildId,
  ownerId,
  roles,
  member,
  overwrites,
}: DiscordChannelPermissionsOptions) => {
  if (Option.contains(ownerId, member.userId)) return ALL_DISCORD_PERMISSIONS;

  const isMemberRole = (id: string) => id !== guildId && Array.contains(member.roleIds, id);
  const base = pipe(
    roles,
    Array.filter(({ id }) => id === guildId || isMemberRole(id)),
    Array.map(({ permissions }) => bits(permissions)),
    Array.reduce(0n, union),
  );

  if (hasPermissions(base, PermissionFlagsBits.Administrator)) return ALL_DISCORD_PERMISSIONS;

  return Array.reduce(
    [
      Array.filter(overwrites, ({ id, type }) => type === OverwriteType.Role && id === guildId),
      Array.filter(overwrites, ({ id, type }) => type === OverwriteType.Role && isMemberRole(id)),
      Array.filter(
        overwrites,
        ({ id, type }) => type === OverwriteType.Member && id === member.userId,
      ),
    ],
    base,
    applyOverwrites,
  );
};
