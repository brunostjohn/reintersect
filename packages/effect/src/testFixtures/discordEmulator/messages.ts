import type {
  DiscordEmulatorState,
  DiscordEmulatorTransition,
  EmulatedDiscordAllowedMentions,
  EmulatedDiscordAttachment,
  EmulatedDiscordAttachmentDescriptor,
  EmulatedDiscordChannel,
  EmulatedDiscordEmoji,
  EmulatedDiscordMessage,
  EmulatedDiscordUpload,
  EmulatedDiscordWebhookAuthor,
} from "#testFixtures/discordEmulator/types";
import { GatewayDispatchEvents, MessageType } from "discord-api-types/v10";
import { Array, Either, Option } from "effect";
import {
  messageDeleteEvent,
  messageEvent,
  pinsEvent,
  reactionEvent,
  threadEvent,
} from "#testFixtures/discordEmulator/events";
import { DISCORD_EMULATOR_FAILURES } from "#testFixtures/discordEmulator/replies";
import {
  givenOrMintedId,
  isoNow,
  mintId,
  snowflakeTimestamp,
} from "#testFixtures/discordEmulator/snowflake";
import { followedBy, replaceById, transition } from "#testFixtures/discordEmulator/state";

const USER_MENTION = /<@!?(\d+)>/g;

const CUSTOM_EMOJI = /^([^:]+):(\d+)$/;

export interface MessageDraft {
  readonly channel: EmulatedDiscordChannel;
  readonly authorId: string;
  readonly content: string;
  readonly id?: string;
  readonly type?: number;
  readonly webhook?: Option.Option<EmulatedDiscordWebhookAuthor>;
  readonly applicationId?: Option.Option<string>;
  readonly embeds?: ReadonlyArray<unknown>;
  readonly components?: ReadonlyArray<unknown>;
  readonly uploads?: ReadonlyArray<EmulatedDiscordUpload>;
  readonly allowedMentions?: Option.Option<EmulatedDiscordAllowedMentions>;
  readonly flags?: number;
  readonly referencedMessageId?: Option.Option<string>;
}

export interface MessageRevision {
  readonly flags?: Option.Option<number>;
  readonly message: EmulatedDiscordMessage;
  readonly content: Option.Option<string>;
  readonly embeds: Option.Option<ReadonlyArray<unknown>>;
  readonly components: Option.Option<ReadonlyArray<unknown>>;
  readonly allowedMentions: Option.Option<EmulatedDiscordAllowedMentions>;
  readonly attachments?: ReadonlyArray<EmulatedDiscordAttachment>;
}

export interface WebhookAttachmentRevision {
  readonly message: EmulatedDiscordMessage;
  readonly descriptors: Option.Option<ReadonlyArray<EmulatedDiscordAttachmentDescriptor>>;
  readonly uploads: ReadonlyArray<EmulatedDiscordUpload>;
}

export interface ReactionChange {
  readonly message: EmulatedDiscordMessage;
  readonly emoji: EmulatedDiscordEmoji;
  readonly userId: string;
}

export interface PinChange {
  readonly channel: EmulatedDiscordChannel;
  readonly message: EmulatedDiscordMessage;
  readonly pinned: boolean;
  readonly actorId: string;
}

const mentionedIn = (content: string, allowed: Option.Option<EmulatedDiscordAllowedMentions>) => {
  const ids = Array.dedupe(Array.map([...content.matchAll(USER_MENTION)], ([, id]) => id));

  return Option.match(allowed, {
    onNone: () => ids,
    onSome: ({ parse, users }) =>
      Array.contains(parse, "users") ? ids : Array.intersection(ids, users),
  });
};

export const parseEmoji = (segment: string) =>
  Either.map(
    Either.liftPredicate(
      segment,
      (value) => value !== "",
      () => DISCORD_EMULATOR_FAILURES.unknownEmoji,
    ),
    (value): EmulatedDiscordEmoji =>
      Option.match(Option.fromNullable(CUSTOM_EMOJI.exec(value)), {
        onNone: () => ({ id: Option.none(), name: value }),
        onSome: ([, name, id]) => ({ id: Option.some(id), name }),
      }),
  );

export const sameEmoji = (left: EmulatedDiscordEmoji, right: EmulatedDiscordEmoji) =>
  Option.match(left.id, {
    onNone: () => Option.isNone(right.id) && left.name === right.name,
    onSome: (id) => Option.contains(right.id, id),
  });

export const hasReacted = ({ message, emoji, userId }: ReactionChange) =>
  Array.some(
    message.reactions,
    (reaction) => sameEmoji(reaction.emoji, emoji) && Array.contains(reaction.userIds, userId),
  );

export const reviveThread = (
  state: DiscordEmulatorState,
  channel: EmulatedDiscordChannel,
): DiscordEmulatorTransition<EmulatedDiscordChannel> =>
  Option.match(
    Option.filter(channel.thread, ({ archived }) => archived),
    {
      onNone: () => transition(state, channel),
      onSome: (thread) => {
        const revived = {
          ...channel,
          thread: Option.some({ ...thread, archived: false, archiveTimestamp: isoNow(state) }),
        };
        const next = { ...state, channels: replaceById(state.channels, revived) };

        return {
          state: next,
          value: revived,
          dispatches: [
            threadEvent({ type: GatewayDispatchEvents.ThreadUpdate, state: next, thread: revived }),
          ],
        };
      },
    },
  );

const mintAttachments = (
  state: DiscordEmulatorState,
  uploads: ReadonlyArray<EmulatedDiscordUpload>,
) =>
  Array.mapAccum(uploads, state, (current, upload) => {
    const [id, next] = mintId(current);

    return [next, { id, ...upload }] as const;
  });

export const reviseWebhookAttachments = (
  state: DiscordEmulatorState,
  { message, descriptors, uploads }: WebhookAttachmentRevision,
) => {
  const [next, minted] = mintAttachments(state, uploads);
  const indexed = Array.map(minted, (attachment, index) => ({ attachment, index }));
  const attachments = Option.match(descriptors, {
    onNone: () => [...message.attachments, ...minted],
    onSome: (requested) =>
      Array.filterMap(requested, (descriptor) => {
        const uploaded = Option.map(
          Array.findFirst(indexed, ({ index }) => String(index) === String(descriptor.id)),
          ({ attachment }) =>
            descriptor.filename === undefined
              ? attachment
              : { ...attachment, filename: descriptor.filename },
        );

        return Option.orElse(uploaded, () =>
          Array.findFirst(message.attachments, ({ id }) => id === String(descriptor.id)),
        );
      }),
  });

  return { state: next, attachments };
};

export const draftMessage = (state: DiscordEmulatorState, draft: MessageDraft) => {
  const [id, minted] = givenOrMintedId(state, draft.id);
  const [stored, attachments] = mintAttachments(minted, draft.uploads ?? []);
  const allowedMentions = draft.allowedMentions ?? Option.none();

  const message: EmulatedDiscordMessage = {
    id,
    channelId: draft.channel.id,
    guildId: draft.channel.guildId,
    type: draft.type ?? MessageType.Default,
    content: draft.content,
    authorId: draft.authorId,
    webhook: draft.webhook ?? Option.none(),
    applicationId: draft.applicationId ?? Option.none(),
    timestamp: snowflakeTimestamp(id),
    editedTimestamp: Option.none(),
    pinned: false,
    embeds: draft.embeds ?? [],
    components: draft.components ?? [],
    attachments,
    allowedMentions,
    mentionIds: mentionedIn(draft.content, allowedMentions),
    flags: draft.flags ?? 0,
    reactions: [],
    referencedMessageId: draft.referencedMessageId ?? Option.none(),
  };

  return [message, stored] as const;
};

export const storeMessage = (
  state: DiscordEmulatorState,
  message: EmulatedDiscordMessage,
): DiscordEmulatorState => ({
  ...state,
  messages: Array.append(state.messages, message),
  channels: Array.map(state.channels, (channel) =>
    channel.id === message.channelId
      ? { ...channel, lastMessageId: Option.some(message.id) }
      : channel,
  ),
});

export const sendMessage = (state: DiscordEmulatorState, draft: MessageDraft) =>
  followedBy(reviveThread(state, draft.channel), (revived, channel) => {
    const [message, minted] = draftMessage(revived, { ...draft, channel });
    const next = storeMessage(minted, message);

    return {
      state: next,
      value: message,
      dispatches: [
        messageEvent({ type: GatewayDispatchEvents.MessageCreate, state: next, message }),
      ],
    };
  });

export const replaceMessage = (state: DiscordEmulatorState, message: EmulatedDiscordMessage) => {
  const next = { ...state, messages: replaceById(state.messages, message) };

  return {
    state: next,
    value: message,
    dispatches: [messageEvent({ type: GatewayDispatchEvents.MessageUpdate, state: next, message })],
  };
};

export const reviseMessage = (
  state: DiscordEmulatorState,
  { message, ...patch }: MessageRevision,
) => {
  const content = Option.getOrElse(patch.content, () => message.content);
  const allowedMentions = Option.orElse(patch.allowedMentions, () => message.allowedMentions);

  return replaceMessage(state, {
    ...message,
    content,
    flags: Option.getOrElse(patch.flags ?? Option.none(), () => message.flags),
    embeds: Option.getOrElse(patch.embeds, () => message.embeds),
    components: Option.getOrElse(patch.components, () => message.components),
    attachments: patch.attachments ?? message.attachments,
    allowedMentions,
    mentionIds: mentionedIn(content, allowedMentions),
    editedTimestamp: Option.some(isoNow(state)),
  });
};

export const deleteMessage = (state: DiscordEmulatorState, message: EmulatedDiscordMessage) => ({
  state: { ...state, messages: Array.filter(state.messages, ({ id }) => id !== message.id) },
  value: message,
  dispatches: [messageDeleteEvent(message)],
});

export const addReaction = (state: DiscordEmulatorState, change: ReactionChange) => {
  const { message, emoji, userId } = change;
  const reactions = Array.some(message.reactions, (reaction) => sameEmoji(reaction.emoji, emoji))
    ? Array.map(message.reactions, (reaction) =>
        sameEmoji(reaction.emoji, emoji)
          ? { ...reaction, userIds: Array.append(reaction.userIds, userId) }
          : reaction,
      )
    : Array.append(message.reactions, { emoji, userIds: [userId] });
  const reacted = { ...message, reactions };
  const next = { ...state, messages: replaceById(state.messages, reacted) };

  return {
    state: next,
    value: reacted,
    dispatches: [
      reactionEvent({
        type: GatewayDispatchEvents.MessageReactionAdd,
        state: next,
        message: reacted,
        emoji,
        userId,
      }),
    ],
  };
};

export const removeReaction = (
  state: DiscordEmulatorState,
  { message, emoji, userId }: ReactionChange,
) => {
  const reactions = Array.filter(
    Array.map(message.reactions, (reaction) =>
      sameEmoji(reaction.emoji, emoji)
        ? { ...reaction, userIds: Array.filter(reaction.userIds, (id) => id !== userId) }
        : reaction,
    ),
    ({ userIds }) => Array.isNonEmptyReadonlyArray(userIds),
  );
  const reacted = { ...message, reactions };
  const next = { ...state, messages: replaceById(state.messages, reacted) };

  return {
    state: next,
    value: reacted,
    dispatches: [
      reactionEvent({
        type: GatewayDispatchEvents.MessageReactionRemove,
        state: next,
        message: reacted,
        emoji,
        userId,
      }),
    ],
  };
};

export const setPinned = (
  state: DiscordEmulatorState,
  { channel, message, pinned, actorId }: PinChange,
) => {
  const changed = followedBy(replaceMessage(state, { ...message, pinned }), (next, updated) => ({
    state: next,
    value: updated,
    dispatches: [pinsEvent(updated, isoNow(next))],
  }));

  if (!pinned) return changed;

  return followedBy(changed, (next, updated) =>
    followedBy(
      sendMessage(next, {
        channel,
        authorId: actorId,
        content: "",
        type: MessageType.ChannelPinnedMessage,
        referencedMessageId: Option.some(updated.id),
      }),
      (noticed) => transition(noticed, updated),
    ),
  );
};
