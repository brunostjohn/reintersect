import type { DiscordAttachment, DiscordMessage } from "#types";
import type { DceAttachment, DceMessage, DceUser } from "./schema.ts";
import type { DceExportFile } from "./types.ts";
import { Array, HashMap, Option, pipe } from "effect";
import { snowflakeToMs } from "#snowflake";
import { assetLocation, assetUrl } from "./paths.ts";

const DCE_MESSAGE_KINDS = HashMap.make(
  ["Default", 0],
  ["RecipientAdd", 1],
  ["RecipientRemove", 2],
  ["Call", 3],
  ["ChannelNameChange", 4],
  ["ChannelIconChange", 5],
  ["ChannelPinnedMessage", 6],
  ["GuildMemberJoin", 7],
  ["ThreadCreated", 18],
  ["Reply", 19],
  ["ThreadStarterMessage", 21],
  ["PollResult", 46],
);

const UNKNOWN_MESSAGE_TYPE = -1;

export const dceMessageType = (kind: string | null | undefined) =>
  pipe(
    Option.fromNullable(kind),
    Option.match({
      onNone: () => 0,
      onSome: (value) =>
        Option.getOrElse(HashMap.get(DCE_MESSAGE_KINDS, value), () =>
          /^\d{1,4}$/.test(value) ? Number(value) : UNKNOWN_MESSAGE_TYPE,
        ),
    }),
  );

const parseTime = (value: string | null | undefined) =>
  pipe(Option.fromNullable(value), Option.map(Date.parse), Option.filter(Number.isFinite));

export const dceDisplayName = (user: DceUser) => user.nickname || user.name || user.id;

const attachment = (entryName: string, source: DceAttachment): DiscordAttachment => ({
  id: source.id,
  filename: source.fileName || source.id,
  contentType: null,
  sizeBytes: source.fileSizeBytes ?? 0,
  ...assetLocation(entryName, source.url),
});

const nonEmpty = (value: string | null | undefined) =>
  Option.getOrNull(Option.filter(Option.fromNullable(value), (text) => text.length > 0));

const discordMessage = (file: DceExportFile, message: DceMessage): DiscordMessage => ({
  id: message.id,
  channelId: file.channel.id,
  type: dceMessageType(message.type),
  content: message.content ?? "",
  author: {
    id: message.author.id,
    username: message.author.name ?? "",
    displayName: dceDisplayName(message.author),
    avatarUrl: assetUrl(file.entryName, message.author.avatarUrl),
    isBot: message.author.isBot ?? false,
  },
  isWebhook: false,
  timestampMs: Option.getOrElse(parseTime(message.timestamp), () => snowflakeToMs(message.id)),
  editedTimestampMs: Option.getOrNull(parseTime(message.timestampEdited)),
  pinned: message.isPinned ?? false,
  attachments: Array.map(message.attachments ?? [], (source) => attachment(file.entryName, source)),
  reactions: Array.map(message.reactions ?? [], (reaction) => ({
    name: reaction.emoji.name ?? "",
    emojiId: nonEmpty(reaction.emoji.id),
    animated: reaction.emoji.isAnimated ?? false,
    count: reaction.count ?? 0,
  })),
  mentions: Array.map(message.mentions ?? [], (user) => ({
    id: user.id,
    displayName: dceDisplayName(user),
  })),
  mentionRoleIds: [],
  referencedMessageId: nonEmpty(message.reference?.messageId),
  forwarded: Array.map(
    Option.toArray(Option.fromNullable(message.forwardedMessage)),
    (forward) => ({
      content: forward.content ?? "",
      attachments: Array.map(forward.attachments ?? [], (source) =>
        attachment(file.entryName, source),
      ),
    }),
  ),
  stickers: Array.map(message.stickers ?? [], (sticker) => ({
    id: sticker.id,
    name: sticker.name ?? "",
  })),
  embeds: Array.map(message.embeds ?? [], (embed) => ({
    title: nonEmpty(embed.title),
    description: nonEmpty(embed.description),
  })),
  poll: null,
});

export const dceToDiscordMessages = (file: DceExportFile) =>
  Array.map(file.messages, (message) => discordMessage(file, message));
