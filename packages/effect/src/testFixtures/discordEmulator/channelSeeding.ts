import type {
  DiscordEmulatorAttempt,
  DiscordEmulatorState,
  DiscordEmulatorStore,
  EmulatedDiscordChannel,
} from "#testFixtures/discordEmulator/types";
import { ChannelFlags, ChannelType, OverwriteType } from "discord-api-types/v10";
import { Array, Either, Option } from "effect";
import { withBits } from "#testFixtures/discordEmulator/bits";
import { draftMessage, storeMessage } from "#testFixtures/discordEmulator/messages";
import { givenOrMintedId, mintId } from "#testFixtures/discordEmulator/snowflake";
import {
  findChannel,
  findGuild,
  findMessage,
  transition,
} from "#testFixtures/discordEmulator/state";
import { draftThread } from "#testFixtures/discordEmulator/threads";

const CHANNEL_TYPES = {
  text: ChannelType.GuildText,
  announcement: ChannelType.GuildAnnouncement,
  forum: ChannelType.GuildForum,
  media: ChannelType.GuildMedia,
  category: ChannelType.GuildCategory,
  voice: ChannelType.GuildVoice,
} as const;

const THREAD_TYPES = {
  public: ChannelType.PublicThread,
  private: ChannelType.PrivateThread,
  announcement: ChannelType.AnnouncementThread,
} as const;

const OVERWRITE_TYPES = { role: OverwriteType.Role, member: OverwriteType.Member } as const;

export interface DiscordEmulatorOverwriteSeed {
  readonly id: string;
  readonly type: keyof typeof OVERWRITE_TYPES;
  readonly allow?: bigint;
  readonly deny?: bigint;
}

export interface DiscordEmulatorChannelSeed {
  readonly guildId: string;
  readonly name: string;
  readonly kind?: keyof typeof CHANNEL_TYPES;
  readonly id?: string;
  readonly parentId?: string;
  readonly topic?: string;
  readonly overwrites?: ReadonlyArray<DiscordEmulatorOverwriteSeed>;
  readonly tags?: ReadonlyArray<{ readonly name: string; readonly moderated?: boolean }>;
  readonly requireTag?: boolean;
  readonly flags?: number;
}

export interface DiscordEmulatorThreadSeed {
  readonly parentId: string;
  readonly name: string;
  readonly ownerId: string;
  readonly id?: string;
  readonly kind?: keyof typeof THREAD_TYPES;
  readonly archived?: boolean;
  readonly locked?: boolean;
  readonly appliedTags?: ReadonlyArray<string>;
}

export interface DiscordEmulatorMessageSeed {
  readonly channelId: string;
  readonly authorId: string;
  readonly content: string;
  readonly id?: string;
  readonly type?: number;
  readonly replyToId?: string;
}

export interface DiscordEmulatorOverwritesChange {
  readonly channelId: string;
  readonly overwrites: ReadonlyArray<DiscordEmulatorOverwriteSeed>;
}

const toOverwrite = ({ id, type, allow = 0n, deny = 0n }: DiscordEmulatorOverwriteSeed) => ({
  id,
  type: OVERWRITE_TYPES[type],
  allow: allow.toString(),
  deny: deny.toString(),
});

export const seedChannel =
  (seed: DiscordEmulatorChannelSeed): DiscordEmulatorAttempt<EmulatedDiscordChannel> =>
  (state) =>
    Either.map(findGuild(state, seed.guildId), (guild) => {
      const [id, minted] = givenOrMintedId(state, seed.id);
      const [tagged, availableTags] = Array.mapAccum(seed.tags ?? [], minted, (current, tag) => {
        const [tagId, next] = mintId(current);

        return [next, { id: tagId, name: tag.name, moderated: tag.moderated ?? false }] as const;
      });

      const channel: EmulatedDiscordChannel = {
        id,
        guildId: guild.id,
        type: CHANNEL_TYPES[seed.kind ?? "text"],
        name: seed.name,
        topic: Option.fromNullable(seed.topic),
        parentId: Option.fromNullable(seed.parentId),
        position: Array.filter(state.channels, ({ guildId }) => guildId === guild.id).length,
        overwrites: Array.map(seed.overwrites ?? [], toOverwrite),
        availableTags,
        flags: withBits(seed.flags ?? 0, seed.requireTag ? ChannelFlags.RequireTag : 0),
        lastMessageId: Option.none(),
        thread: Option.none(),
      };

      return transition({ ...tagged, channels: Array.append(tagged.channels, channel) }, channel);
    });

export const seedThread =
  (seed: DiscordEmulatorThreadSeed): DiscordEmulatorAttempt<EmulatedDiscordChannel> =>
  (state) =>
    Either.map(findChannel(state, seed.parentId), (parent) => {
      const [thread, seeded] = draftThread(state, {
        id: seed.id,
        parent,
        name: seed.name,
        ownerId: seed.ownerId,
        type: seed.kind === undefined ? undefined : THREAD_TYPES[seed.kind],
        archived: seed.archived,
        locked: seed.locked,
        appliedTags: seed.appliedTags,
      });

      return transition(seeded, thread);
    });

export const seedMessage = (seed: DiscordEmulatorMessageSeed) => (state: DiscordEmulatorState) =>
  Either.gen(function* () {
    const channel = yield* findChannel(state, seed.channelId);
    const referenced = yield* Option.match(Option.fromNullable(seed.replyToId), {
      onNone: () => Either.right(Option.none<string>()),
      onSome: (messageId) =>
        Either.map(findMessage(state, { channelId: channel.id, messageId }), ({ id }) =>
          Option.some(id),
        ),
    });

    const [message, minted] = draftMessage(state, {
      id: seed.id,
      channel,
      authorId: seed.authorId,
      content: seed.content,
      type: seed.type,
      referencedMessageId: referenced,
    });

    return transition(storeMessage(minted, message), message);
  });

export const makeChannelSeeds = ({ commit, perform }: DiscordEmulatorStore) => ({
  seedChannel: (seed: DiscordEmulatorChannelSeed) => perform(seedChannel(seed)),
  seedThread: (seed: DiscordEmulatorThreadSeed) => perform(seedThread(seed)),
  seedMessage: (seed: DiscordEmulatorMessageSeed) => perform(seedMessage(seed)),
  setOverwrites: ({ channelId, overwrites }: DiscordEmulatorOverwritesChange) =>
    commit((state) =>
      transition(
        {
          ...state,
          channels: Array.map(state.channels, (channel) =>
            channel.id === channelId
              ? { ...channel, overwrites: Array.map(overwrites, toOverwrite) }
              : channel,
          ),
        },
        undefined,
      ),
    ),
});
