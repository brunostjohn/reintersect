import type {
  DiscordEmulatorDispatch,
  DiscordEmulatorState,
  EmulatedDiscordChannel,
  EmulatedDiscordEmoji,
  EmulatedDiscordGuild,
  EmulatedDiscordMember,
  EmulatedDiscordMessage,
} from "#testFixtures/discordEmulator/types";
import { GatewayDispatchEvents } from "discord-api-types/v10";
import { Array, Either, Option, pipe, Struct } from "effect";
import { findMember, findUser } from "#testFixtures/discordEmulator/state";
import {
  wireChannel,
  wireGuild,
  wireMember,
  wireMessage,
  wireUser,
} from "#testFixtures/discordEmulator/wire";

type MessageEventType = GatewayDispatchEvents.MessageCreate | GatewayDispatchEvents.MessageUpdate;

type ThreadEventType = GatewayDispatchEvents.ThreadCreate | GatewayDispatchEvents.ThreadUpdate;

type ReactionEventType =
  | GatewayDispatchEvents.MessageReactionAdd
  | GatewayDispatchEvents.MessageReactionRemove;

type MemberEventType =
  | GatewayDispatchEvents.GuildMemberAdd
  | GatewayDispatchEvents.GuildMemberUpdate;

interface MessageEventOptions {
  readonly type: MessageEventType;
  readonly state: DiscordEmulatorState;
  readonly message: EmulatedDiscordMessage;
}

interface ReactionEventOptions {
  readonly type: ReactionEventType;
  readonly state: DiscordEmulatorState;
  readonly message: EmulatedDiscordMessage;
  readonly emoji: EmulatedDiscordEmoji;
  readonly userId: string;
}

interface ThreadEventOptions {
  readonly type: ThreadEventType;
  readonly state: DiscordEmulatorState;
  readonly thread: EmulatedDiscordChannel;
}

interface ChannelEventOptions {
  readonly type: GatewayDispatchEvents.ChannelUpdate | GatewayDispatchEvents.ChannelDelete;
  readonly state: DiscordEmulatorState;
  readonly channel: EmulatedDiscordChannel;
}

interface GuildCreateEventOptions {
  readonly state: DiscordEmulatorState;
  readonly guild: EmulatedDiscordGuild;
  readonly botUserId: string;
}

interface MemberEventOptions {
  readonly type: MemberEventType;
  readonly state: DiscordEmulatorState;
  readonly member: EmulatedDiscordMember;
}

const authorMember = (state: DiscordEmulatorState, { guildId, authorId }: EmulatedDiscordMessage) =>
  Either.match(findMember(state, { guildId, userId: authorId }), {
    onLeft: () => ({}),
    onRight: (member) => ({ member: Struct.omit(wireMember(state, member), "user") }),
  });

export const messageEvent = ({
  type,
  state,
  message,
}: MessageEventOptions): DiscordEmulatorDispatch => ({
  type,
  data: {
    ...wireMessage({ state, message }),
    guild_id: message.guildId,
    ...Option.match(message.webhook, {
      onNone: () => authorMember(state, message),
      onSome: () => ({}),
    }),
  },
});

export const messageDeleteEvent = ({
  id,
  channelId,
  guildId,
}: EmulatedDiscordMessage): DiscordEmulatorDispatch => ({
  type: GatewayDispatchEvents.MessageDelete,
  data: { id, channel_id: channelId, guild_id: guildId },
});

export const reactionEvent = ({
  type,
  state,
  message,
  emoji,
  userId,
}: ReactionEventOptions): DiscordEmulatorDispatch => ({
  type,
  data: {
    user_id: userId,
    channel_id: message.channelId,
    message_id: message.id,
    guild_id: message.guildId,
    emoji: { id: Option.getOrNull(emoji.id), name: emoji.name },
    burst: false,
    type: 0,
    ...(type === GatewayDispatchEvents.MessageReactionAdd
      ? {
          message_author_id: message.authorId,
          member: Either.getOrUndefined(
            Either.map(findMember(state, { guildId: message.guildId, userId }), (member) =>
              wireMember(state, member),
            ),
          ),
        }
      : {}),
  },
});

export const threadEvent = ({
  type,
  state,
  thread,
}: ThreadEventOptions): DiscordEmulatorDispatch => ({
  type,
  data: {
    ...wireChannel(state, thread),
    ...(type === GatewayDispatchEvents.ThreadCreate ? { newly_created: true } : {}),
  },
});

export const channelEvent = ({
  type,
  state,
  channel,
}: ChannelEventOptions): DiscordEmulatorDispatch => ({ type, data: wireChannel(state, channel) });

export const threadDeleteEvent = ({
  id,
  guildId,
  parentId,
  type,
}: EmulatedDiscordChannel): DiscordEmulatorDispatch => ({
  type: GatewayDispatchEvents.ThreadDelete,
  data: { id, guild_id: guildId, parent_id: Option.getOrNull(parentId), type },
});

export const pinsEvent = (
  { guildId, channelId }: EmulatedDiscordMessage,
  timestamp: string,
): DiscordEmulatorDispatch => ({
  type: GatewayDispatchEvents.ChannelPinsUpdate,
  data: { guild_id: guildId, channel_id: channelId, last_pin_timestamp: timestamp },
});

export const webhooksEvent = (guildId: string, channelId: string): DiscordEmulatorDispatch => ({
  type: GatewayDispatchEvents.WebhooksUpdate,
  data: { guild_id: guildId, channel_id: channelId },
});

export const guildCreateEvent = ({
  state,
  guild,
  botUserId,
}: GuildCreateEventOptions): DiscordEmulatorDispatch => {
  const members = Array.filter(state.members, ({ guildId }) => guildId === guild.id);
  const channels = Array.filter(state.channels, ({ guildId }) => guildId === guild.id);

  return {
    type: GatewayDispatchEvents.GuildCreate,
    data: {
      ...wireGuild(state, guild),
      joined_at: pipe(
        Array.findFirst(members, ({ userId }) => userId === botUserId),
        Option.map(({ joinedAt }) => joinedAt),
        Option.getOrNull,
      ),
      large: false,
      unavailable: false,
      member_count: members.length,
      voice_states: [],
      presences: [],
      stage_instances: [],
      guild_scheduled_events: [],
      members: pipe(
        members,
        Array.filter(({ userId }) => userId === botUserId),
        Array.map((member) => wireMember(state, member)),
      ),
      channels: pipe(
        channels,
        Array.filter(({ thread }) => Option.isNone(thread)),
        Array.map((channel) => wireChannel(state, channel)),
      ),
      threads: pipe(
        channels,
        Array.filter(({ thread }) => Option.exists(thread, ({ archived }) => !archived)),
        Array.map((thread) => wireChannel(state, thread)),
      ),
    },
  };
};

export const guildDeleteEvent = (guildId: string): DiscordEmulatorDispatch => ({
  type: GatewayDispatchEvents.GuildDelete,
  data: { id: guildId },
});

export const memberEvent = ({
  type,
  state,
  member,
}: MemberEventOptions): DiscordEmulatorDispatch => ({
  type,
  data: { ...wireMember(state, member), guild_id: member.guildId },
});

export const memberRemoveEvent = (
  state: DiscordEmulatorState,
  { guildId, userId }: EmulatedDiscordMember,
): DiscordEmulatorDispatch => ({
  type: GatewayDispatchEvents.GuildMemberRemove,
  data: {
    guild_id: guildId,
    user: Either.getOrUndefined(Either.map(findUser(state, userId), wireUser)),
  },
});
