import type {
  DiscordEmulatorState,
  EmulatedDiscordChannel,
} from "#testFixtures/discordEmulator/types";
import { ChannelFlags, ChannelType, GatewayDispatchEvents } from "discord-api-types/v10";
import { Array, Either, Option } from "effect";
import { hasBits } from "#testFixtures/discordEmulator/bits";
import { threadEvent } from "#testFixtures/discordEmulator/events";
import {
  DISCORD_EMULATOR_FAILURES,
  ensure,
  invalidFormBody,
} from "#testFixtures/discordEmulator/replies";
import { givenOrMintedId, isoNow } from "#testFixtures/discordEmulator/snowflake";
import { replaceById } from "#testFixtures/discordEmulator/state";

const DEFAULT_AUTO_ARCHIVE_MINUTES = 1440;

const AUTO_ARCHIVE_MINUTES: ReadonlyArray<number> = [60, 1440, 4320, 10_080];

const MAX_THREAD_NAME_LENGTH = 100;

const MAX_APPLIED_TAGS = 5;

export interface ThreadDraft {
  readonly parent: EmulatedDiscordChannel;
  readonly name: string;
  readonly ownerId: string;
  readonly id?: string;
  readonly type?: number;
  readonly autoArchiveMinutes?: number;
  readonly appliedTags?: ReadonlyArray<string>;
  readonly archived?: boolean;
  readonly locked?: boolean;
}

export interface ThreadRevision {
  readonly thread: EmulatedDiscordChannel;
  readonly name: Option.Option<string>;
  readonly archived: Option.Option<boolean>;
  readonly locked: Option.Option<boolean>;
  readonly appliedTags: Option.Option<ReadonlyArray<string>>;
}

export const validThreadName = (name: string) =>
  ensure(
    name.length > 0 && name.length <= MAX_THREAD_NAME_LENGTH,
    invalidFormBody("name", "Must be between 1 and 100 in length."),
  );

export const validAutoArchive = (minutes: Option.Option<number>) =>
  ensure(
    Option.match(minutes, {
      onNone: () => true,
      onSome: (value) => Array.contains(AUTO_ARCHIVE_MINUTES, value),
    }),
    invalidFormBody("auto_archive_duration", "Value must be one of (60, 1440, 4320, 10080)."),
  );

export const validTags = (channel: EmulatedDiscordChannel, appliedTags: ReadonlyArray<string>) =>
  Either.gen(function* () {
    yield* ensure(
      appliedTags.length <= MAX_APPLIED_TAGS,
      invalidFormBody("applied_tags", "Must be 5 or fewer in length."),
    );
    yield* ensure(
      Array.every(appliedTags, (tagId) =>
        Array.some(channel.availableTags, ({ id }) => id === tagId),
      ),
      invalidFormBody("applied_tags", "Invalid tag."),
    );
    yield* ensure(
      Array.isNonEmptyReadonlyArray(appliedTags) ||
        !hasBits(channel.flags, ChannelFlags.RequireTag),
      DISCORD_EMULATOR_FAILURES.tagRequired,
    );
  });

export const threadTypeIn = ({ type }: EmulatedDiscordChannel) =>
  type === ChannelType.GuildAnnouncement
    ? ChannelType.AnnouncementThread
    : ChannelType.PublicThread;

export const draftThread = (state: DiscordEmulatorState, draft: ThreadDraft) => {
  const [id, minted] = givenOrMintedId(state, draft.id);

  const thread: EmulatedDiscordChannel = {
    id,
    guildId: draft.parent.guildId,
    type: draft.type ?? threadTypeIn(draft.parent),
    name: draft.name,
    topic: Option.none(),
    parentId: Option.some(draft.parent.id),
    position: 0,
    overwrites: [],
    availableTags: [],
    flags: 0,
    lastMessageId: Option.none(),
    thread: Option.some({
      ownerId: draft.ownerId,
      archived: draft.archived ?? false,
      locked: draft.locked ?? false,
      autoArchiveMinutes: draft.autoArchiveMinutes ?? DEFAULT_AUTO_ARCHIVE_MINUTES,
      archiveTimestamp: isoNow(state),
      createTimestamp: isoNow(state),
      appliedTags: draft.appliedTags ?? [],
    }),
  };

  return [thread, { ...minted, channels: Array.append(minted.channels, thread) }] as const;
};

export const openThread = (state: DiscordEmulatorState, draft: ThreadDraft) => {
  const [thread, next] = draftThread(state, draft);

  return {
    state: next,
    value: thread,
    dispatches: [threadEvent({ type: GatewayDispatchEvents.ThreadCreate, state: next, thread })],
  };
};

export const reviseThread = (
  state: DiscordEmulatorState,
  { thread, name, archived, locked, appliedTags }: ThreadRevision,
) => {
  const revised = {
    ...thread,
    name: Option.getOrElse(name, () => thread.name),
    thread: Option.map(thread.thread, (current) => ({
      ...current,
      archived: Option.getOrElse(archived, () => current.archived),
      locked: Option.getOrElse(locked, () => current.locked),
      appliedTags: Option.getOrElse(appliedTags, () => current.appliedTags),
      archiveTimestamp: Option.match(archived, {
        onNone: () => current.archiveTimestamp,
        onSome: () => isoNow(state),
      }),
    })),
  };
  const next = { ...state, channels: replaceById(state.channels, revised) };

  return {
    state: next,
    value: revised,
    dispatches: [
      threadEvent({ type: GatewayDispatchEvents.ThreadUpdate, state: next, thread: revised }),
    ],
  };
};
