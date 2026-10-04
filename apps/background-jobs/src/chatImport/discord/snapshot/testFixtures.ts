import type {
  DiscordChannel,
  DiscordGuild,
  DiscordMember,
  DiscordMessage,
  DiscordThread,
  DiscordUser,
} from "@reintersect/effect/services";
import { msToSnowflake } from "@reintersect/discord-export";
import { Option } from "effect";

export const GUILD_ID = msToSnowflake(Date.parse("2020-01-01T00:00:00.000Z"));

export const snowflakeAt = (iso: string, sequence = 0) =>
  (BigInt(msToSnowflake(Date.parse(iso))) + BigInt(sequence)).toString();

export const discordUser = (fields: Partial<DiscordUser> & Pick<DiscordUser, "id">) =>
  ({
    username: `user-${fields.id}`,
    globalName: Option.none(),
    avatar: Option.none(),
    bot: false,
    system: false,
    ...fields,
  }) satisfies DiscordUser;

export const discordGuild = (fields: Partial<DiscordGuild> = {}) =>
  ({
    id: GUILD_ID,
    name: "Acme",
    icon: Option.none(),
    ownerId: Option.some("owner"),
    systemChannelId: Option.none(),
    rulesChannelId: Option.none(),
    description: Option.none(),
    vanityUrlCode: Option.none(),
    approximateMemberCount: Option.some(5),
    roles: [{ id: GUILD_ID, name: "@everyone", permissions: "1024", position: 0, managed: false }],
    emojis: [],
    ...fields,
  }) satisfies DiscordGuild;

export const discordChannel = (fields: Partial<DiscordChannel> & Pick<DiscordChannel, "id">) =>
  ({
    type: 0,
    name: Option.some(`channel-${fields.id}`),
    topic: Option.none(),
    parentId: Option.none(),
    position: 0,
    nsfw: false,
    permissionOverwrites: [],
    lastMessageId: Option.none(),
    availableTags: [],
    flags: 0,
    ...fields,
  }) satisfies DiscordChannel;

export const discordThread = (
  fields: Partial<DiscordThread> & Pick<DiscordThread, "id" | "parentId">,
) =>
  ({
    type: 11,
    name: Option.some(`thread-${fields.id}`),
    ownerId: Option.none(),
    lastMessageId: Option.none(),
    messageCount: Option.none(),
    totalMessageSent: Option.none(),
    memberCount: Option.none(),
    appliedTags: [],
    flags: 0,
    threadMetadata: Option.none(),
    ...fields,
  }) satisfies DiscordThread;

export const discordMessage = (
  fields: Partial<DiscordMessage> & Pick<DiscordMessage, "id" | "channelId" | "author">,
) =>
  ({
    type: 0,
    content: "",
    webhookId: Option.none(),
    applicationId: Option.none(),
    timestamp: "",
    editedTimestamp: Option.none(),
    pinned: false,
    mentions: [],
    mentionRoles: [],
    mentionEveryone: false,
    attachments: [],
    embeds: [],
    reactions: [],
    messageReference: Option.none(),
    referencedMessage: Option.none(),
    messageSnapshots: [],
    thread: Option.none(),
    stickerItems: [],
    poll: Option.none(),
    flags: 0,
    interactionMetadata: Option.none(),
    ...fields,
  }) satisfies DiscordMessage;

export const discordMember = (user: DiscordUser, roles: ReadonlyArray<string> = []) =>
  ({
    user,
    nick: Option.none(),
    avatar: Option.none(),
    roles,
    joinedAt: Option.none(),
  }) satisfies DiscordMember;
