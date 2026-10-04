import type { DiscordAttachment, DiscordMessage } from "@reintersect/discord-export";
import type {
  DiscordAttachment as DiscordApiAttachment,
  DiscordMessage as DiscordApiMessage,
  DiscordUser,
} from "@reintersect/effect/services";
import { snowflakeToMs } from "@reintersect/discord-export";
import { discordUserAvatarUrl } from "@reintersect/effect/services";
import { Array, Option, pipe } from "effect";

const REPLY_REFERENCE_TYPE = 0;

const userDisplayName = (user: DiscordUser) =>
  Option.getOrElse(
    Option.filter(user.globalName, (name) => name.length > 0),
    () => user.username,
  );

const parseTime = (value: string) => Option.liftPredicate(Date.parse(value), Number.isFinite);

const toAttachment = (attachment: DiscordApiAttachment): DiscordAttachment => ({
  id: attachment.id,
  filename: attachment.filename || attachment.id,
  contentType: Option.getOrNull(attachment.contentType),
  sizeBytes: attachment.size,
  url: attachment.url,
  localPath: null,
});

const replyTarget = (message: DiscordApiMessage) =>
  pipe(
    message.messageReference,
    Option.filter(({ type }) => type === REPLY_REFERENCE_TYPE),
    Option.flatMap(({ messageId }) => messageId),
    Option.orElse(() => Option.map(message.referencedMessage, ({ id }) => id)),
    Option.getOrNull,
  );

interface ToDiscordMessageOptions {
  readonly cdnBaseUrl: string;
}

export const toDiscordMessage = (
  message: DiscordApiMessage,
  { cdnBaseUrl }: ToDiscordMessageOptions,
): DiscordMessage => ({
  id: message.id,
  channelId: message.channelId,
  type: message.type,
  content: message.content,
  author: {
    id: message.author.id,
    username: message.author.username,
    displayName: userDisplayName(message.author),
    avatarUrl: discordUserAvatarUrl({
      cdnBaseUrl,
      userId: message.author.id,
      avatar: message.author.avatar,
    }),
    isBot: message.author.bot || message.author.system,
  },
  isWebhook: Option.isSome(message.webhookId),
  timestampMs: Option.getOrElse(parseTime(message.timestamp), () => snowflakeToMs(message.id)),
  editedTimestampMs: Option.getOrNull(Option.flatMap(message.editedTimestamp, parseTime)),
  pinned: message.pinned,
  attachments: Array.map(message.attachments, toAttachment),
  reactions: Array.map(message.reactions, ({ emoji, count }) => ({
    name: Option.getOrElse(emoji.name, () => ""),
    emojiId: Option.getOrNull(emoji.id),
    animated: emoji.animated,
    count,
  })),
  mentions: Array.map(message.mentions, (user) => ({
    id: user.id,
    displayName: userDisplayName(user),
  })),
  mentionRoleIds: message.mentionRoles,
  referencedMessageId: replyTarget(message),
  forwarded: Array.map(message.messageSnapshots, ({ message: snapshot }) => ({
    content: snapshot.content,
    attachments: Array.map(snapshot.attachments, toAttachment),
  })),
  stickers: Array.map(message.stickerItems, ({ id, name }) => ({ id, name })),
  embeds: Array.map(message.embeds, ({ title, description }) => ({
    title: Option.getOrNull(title),
    description: Option.getOrNull(description),
  })),
  poll: pipe(
    message.poll,
    Option.map(({ question, answers }) => ({
      question: Option.getOrElse(question.text, () => ""),
      answers: Array.map(answers, ({ pollMedia }) => Option.getOrElse(pollMedia.text, () => "")),
    })),
    Option.getOrNull,
  ),
});
