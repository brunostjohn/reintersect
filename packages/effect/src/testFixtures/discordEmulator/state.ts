import type {
  DiscordEmulatorState,
  DiscordEmulatorTransition,
  EmulatedDiscordChannel,
  EmulatedDiscordUser,
} from "#testFixtures/discordEmulator/types";
import { ChannelType } from "discord-api-types/v10";
import { Array, Either, Option } from "effect";
import { DISCORD_EMULATOR_APPS } from "#testFixtures/discordEmulator/apps";
import { DISCORD_EMULATOR_FAILURES } from "#testFixtures/discordEmulator/replies";

interface MessageLocator {
  readonly channelId: string;
  readonly messageId: string;
}

interface MemberLocator {
  readonly guildId: string;
  readonly userId: string;
}

const POST_CHANNEL_TYPES: ReadonlyArray<number> = [ChannelType.GuildForum, ChannelType.GuildMedia];

export const INITIAL_DISCORD_EMULATOR_STATE: DiscordEmulatorState = {
  nowMs: 0,
  sequence: 0,
  gatewayUrl: Option.none(),
  users: Array.map(
    DISCORD_EMULATOR_APPS,
    ({ clientId, botUsername }) =>
      ({
        id: clientId,
        username: botUsername,
        globalName: Option.none(),
        avatar: Option.none(),
        bot: true,
      }) satisfies EmulatedDiscordUser,
  ),
  guilds: [],
  roles: [],
  members: [],
  channels: [],
  messages: [],
  webhooks: [],
  grants: [],
  tokens: [],
  commands: [],
  interactions: [],
  interactionResponses: [],
  requests: [],
  faults: [],
};

export const transition = <A>(
  state: DiscordEmulatorState,
  value: A,
): DiscordEmulatorTransition<A> => ({ state, value, dispatches: [] });

export const followedBy = <A, B>(
  first: DiscordEmulatorTransition<A>,
  next: (state: DiscordEmulatorState, value: A) => DiscordEmulatorTransition<B>,
): DiscordEmulatorTransition<B> => {
  const second = next(first.state, first.value);

  return { ...second, dispatches: [...first.dispatches, ...second.dispatches] };
};

export const replaceById = <A extends { readonly id: string }>(items: ReadonlyArray<A>, next: A) =>
  Array.map(items, (item) => (item.id === next.id ? next : item));

export const isThread = ({ thread }: EmulatedDiscordChannel) => Option.isSome(thread);

export const isPostChannel = ({ type }: EmulatedDiscordChannel) =>
  Array.contains(POST_CHANNEL_TYPES, type);

export const findGuild = (state: DiscordEmulatorState, guildId: string) =>
  Either.fromOption(
    Array.findFirst(state.guilds, ({ id }) => id === guildId),
    () => DISCORD_EMULATOR_FAILURES.unknownGuild,
  );

export const findChannel = (state: DiscordEmulatorState, channelId: string) =>
  Either.fromOption(
    Array.findFirst(state.channels, ({ id }) => id === channelId),
    () => DISCORD_EMULATOR_FAILURES.unknownChannel,
  );

export const findMessage = (
  state: DiscordEmulatorState,
  { channelId, messageId }: MessageLocator,
) =>
  Either.fromOption(
    Array.findFirst(
      state.messages,
      (message) => message.id === messageId && message.channelId === channelId,
    ),
    () => DISCORD_EMULATOR_FAILURES.unknownMessage,
  );

export const findUser = (state: DiscordEmulatorState, userId: string) =>
  Either.fromOption(
    Array.findFirst(state.users, ({ id }) => id === userId),
    () => DISCORD_EMULATOR_FAILURES.unknownUser,
  );

export const findMember = (state: DiscordEmulatorState, { guildId, userId }: MemberLocator) =>
  Either.fromOption(
    Array.findFirst(
      state.members,
      (member) => member.guildId === guildId && member.userId === userId,
    ),
    () => DISCORD_EMULATOR_FAILURES.unknownMember,
  );

export const findWebhook = (state: DiscordEmulatorState, webhookId: string) =>
  Either.fromOption(
    Array.findFirst(state.webhooks, ({ id }) => id === webhookId),
    () => DISCORD_EMULATOR_FAILURES.unknownWebhook,
  );

export const overwriteSource = (state: DiscordEmulatorState, channel: EmulatedDiscordChannel) =>
  Option.match(channel.thread, {
    onNone: () => channel,
    onSome: () =>
      Option.getOrElse(
        Option.flatMap(channel.parentId, (parentId) =>
          Array.findFirst(state.channels, ({ id }) => id === parentId),
        ),
        () => channel,
      ),
  });
