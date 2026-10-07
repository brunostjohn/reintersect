import type {
  DiscordEmulatorState,
  DiscordEmulatorStore,
} from "#testFixtures/discordEmulator/types";
import { Array, Either, Option, pipe } from "effect";
import { sortedBySnowflake } from "#testFixtures/discordEmulator/snowflake";
import { findChannel, findMessage } from "#testFixtures/discordEmulator/state";

const channelMessages = (state: DiscordEmulatorState, channelId: string) =>
  sortedBySnowflake(Array.filter(state.messages, (message) => message.channelId === channelId));

export const makeInspection = ({ read }: DiscordEmulatorStore) => ({
  snapshot: read((state) => state),
  messages: (channelId: string) => read((state) => channelMessages(state, channelId)),
  message: (channelId: string, messageId: string) =>
    read((state) => Either.getRight(findMessage(state, { channelId, messageId }))),
  webhookMessages: (channelId: string) =>
    read((state) =>
      Array.filter(channelMessages(state, channelId), ({ webhook }) => Option.isSome(webhook)),
    ),
  reactions: (channelId: string, messageId: string) =>
    read((state) =>
      pipe(
        Either.getRight(findMessage(state, { channelId, messageId })),
        Option.match({ onNone: () => [], onSome: ({ reactions }) => reactions }),
      ),
    ),
  pins: (channelId: string) =>
    read((state) =>
      Array.filterMap(channelMessages(state, channelId), ({ id, pinned }) =>
        pinned ? Option.some(id) : Option.none(),
      ),
    ),
  channel: (channelId: string) => read((state) => Either.getRight(findChannel(state, channelId))),
  threads: (parentId: string) =>
    read((state) =>
      Array.filter(
        state.channels,
        (channel) => Option.isSome(channel.thread) && Option.contains(channel.parentId, parentId),
      ),
    ),
  webhooks: (channelId: string) =>
    read((state) => Array.filter(state.webhooks, (webhook) => webhook.channelId === channelId)),
  members: (guildId: string) =>
    read((state) => Array.filter(state.members, (member) => member.guildId === guildId)),
  requests: read(({ requests }) => requests),
  interactionResponses: read(({ interactionResponses }) => interactionResponses),
  commands: read(({ commands }) => commands),
  tokens: read(({ tokens }) => tokens),
});
