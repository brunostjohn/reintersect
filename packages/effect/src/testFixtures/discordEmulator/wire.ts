import type {
  DiscordEmulatorState,
  EmulatedDiscordChannel,
  EmulatedDiscordGuild,
  EmulatedDiscordMember,
  EmulatedDiscordMessage,
  EmulatedDiscordRole,
  EmulatedDiscordThread,
  EmulatedDiscordUser,
  EmulatedDiscordWebhook,
} from "#testFixtures/discordEmulator/types";
import { Array, Either, Option, pipe } from "effect";
import { findUser } from "#testFixtures/discordEmulator/state";

const CDN = "https://cdn.discordapp.com";

interface WireMessageOptions {
  readonly state: DiscordEmulatorState;
  readonly message: EmulatedDiscordMessage;
  readonly viewerId?: string;
}

export const wireUser = ({ id, username, globalName, avatar, bot }: EmulatedDiscordUser) => ({
  id,
  username,
  global_name: Option.getOrNull(globalName),
  avatar: Option.getOrNull(avatar),
  discriminator: "0",
  bot,
  system: false,
});

const wireAuthor = (state: DiscordEmulatorState, { authorId, webhook }: EmulatedDiscordMessage) =>
  Option.match(webhook, {
    onNone: () =>
      Either.match(findUser(state, authorId), {
        onLeft: () => ({ id: authorId, username: "unknown", global_name: null, avatar: null }),
        onRight: wireUser,
      }),
    onSome: ({ webhookId, username }) => ({
      id: webhookId,
      username,
      global_name: null,
      avatar: null,
      discriminator: "0000",
      bot: true,
    }),
  });

export const wireRole = ({ id, name, permissions, position, managed }: EmulatedDiscordRole) => ({
  id,
  name,
  permissions,
  position,
  managed,
  color: 0,
  hoist: false,
  mentionable: false,
});

export const wireMember = (state: DiscordEmulatorState, member: EmulatedDiscordMember) => ({
  user: Either.getOrUndefined(Either.map(findUser(state, member.userId), wireUser)),
  nick: Option.getOrNull(member.nick),
  avatar: null,
  roles: member.roleIds,
  joined_at: member.joinedAt,
  deaf: false,
  mute: false,
  flags: 0,
});

export const wireGuild = (state: DiscordEmulatorState, guild: EmulatedDiscordGuild) => ({
  id: guild.id,
  name: guild.name,
  icon: Option.getOrNull(guild.icon),
  owner_id: guild.ownerId,
  system_channel_id: null,
  rules_channel_id: null,
  description: null,
  vanity_url_code: null,
  features: [],
  emojis: [],
  roles: pipe(
    state.roles,
    Array.filter(({ guildId }) => guildId === guild.id),
    Array.map(wireRole),
  ),
});

const threadFields =
  (state: DiscordEmulatorState, channelId: string) => (thread: EmulatedDiscordThread) => {
    const sent = Array.filter(state.messages, (message) => message.channelId === channelId).length;

    return {
      owner_id: thread.ownerId,
      message_count: sent,
      total_message_sent: sent,
      member_count: 1,
      applied_tags: thread.appliedTags,
      thread_metadata: {
        archived: thread.archived,
        auto_archive_duration: thread.autoArchiveMinutes,
        archive_timestamp: thread.archiveTimestamp,
        locked: thread.locked,
        create_timestamp: thread.createTimestamp,
      },
    };
  };

export const wireChannel = (state: DiscordEmulatorState, channel: EmulatedDiscordChannel) => ({
  id: channel.id,
  type: channel.type,
  guild_id: channel.guildId,
  name: channel.name,
  topic: Option.getOrNull(channel.topic),
  parent_id: Option.getOrNull(channel.parentId),
  position: channel.position,
  nsfw: false,
  rate_limit_per_user: 0,
  last_message_id: Option.getOrNull(channel.lastMessageId),
  flags: channel.flags,
  ...Option.match(channel.thread, {
    onNone: () => ({
      permission_overwrites: channel.overwrites,
      available_tags: Array.map(channel.availableTags, ({ id, name, moderated }) => ({
        id,
        name,
        moderated,
        emoji_id: null,
        emoji_name: null,
      })),
    }),
    onSome: threadFields(state, channel.id),
  }),
});

const wireContent = ({ state, message, viewerId }: WireMessageOptions) => ({
  id: message.id,
  channel_id: message.channelId,
  type: message.type,
  content: message.content,
  author: wireAuthor(state, message),
  timestamp: message.timestamp,
  edited_timestamp: Option.getOrNull(message.editedTimestamp),
  tts: false,
  pinned: message.pinned,
  mention_everyone: false,
  mention_roles: [],
  mentions: pipe(
    message.mentionIds,
    Array.filterMap((userId) => Either.getRight(findUser(state, userId))),
    Array.map(wireUser),
  ),
  attachments: Array.map(message.attachments, ({ id, filename, contentType, size }) => ({
    id,
    filename,
    size,
    content_type: Option.getOrNull(contentType),
    url: `${CDN}/attachments/${message.channelId}/${id}/${filename}`,
    proxy_url: `${CDN}/attachments/${message.channelId}/${id}/${filename}`,
  })),
  embeds: message.embeds,
  components: message.components,
  reactions: Array.map(message.reactions, ({ emoji, userIds }) => ({
    emoji: { id: Option.getOrNull(emoji.id), name: emoji.name },
    count: userIds.length,
    count_details: { burst: 0, normal: userIds.length },
    me: viewerId !== undefined && Array.contains(userIds, viewerId),
    me_burst: false,
    burst_colors: [],
  })),
  flags: message.flags,
  ...Option.match(message.webhook, {
    onNone: () => ({}),
    onSome: ({ webhookId }) => ({ webhook_id: webhookId }),
  }),
  ...Option.match(message.applicationId, {
    onNone: () => ({}),
    onSome: (applicationId) => ({ application_id: applicationId }),
  }),
});

const wireReference = (state: DiscordEmulatorState, message: EmulatedDiscordMessage) =>
  Option.match(message.referencedMessageId, {
    onNone: () => ({}),
    onSome: (messageId) => ({
      message_reference: {
        type: 0,
        message_id: messageId,
        channel_id: message.channelId,
        guild_id: message.guildId,
      },
      referenced_message: pipe(
        Array.findFirst(state.messages, ({ id }) => id === messageId),
        Option.map((referenced) => wireContent({ state, message: referenced })),
        Option.getOrNull,
      ),
    }),
  });

const wireStartedThread = (state: DiscordEmulatorState, message: EmulatedDiscordMessage) =>
  pipe(
    Array.findFirst(state.channels, ({ id }) => id === message.id && id !== message.channelId),
    Option.match({
      onNone: () => ({}),
      onSome: (thread) => ({ thread: wireChannel(state, thread) }),
    }),
  );

export const wireMessage = (options: WireMessageOptions) => ({
  ...wireContent(options),
  ...wireReference(options.state, options.message),
  ...wireStartedThread(options.state, options.message),
});

export const wireWebhook = (state: DiscordEmulatorState, webhook: EmulatedDiscordWebhook) => ({
  id: webhook.id,
  type: 1,
  guild_id: webhook.guildId,
  channel_id: webhook.channelId,
  name: webhook.name,
  avatar: null,
  token: webhook.token,
  application_id: webhook.applicationId,
  user: Either.getOrUndefined(Either.map(findUser(state, webhook.applicationId), wireUser)),
  url: `https://discord.com/api/webhooks/${webhook.id}/${webhook.token}`,
});
