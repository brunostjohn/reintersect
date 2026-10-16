import type {
  DiscordEmulatorState,
  DiscordEmulatorStore,
  EmulatedDiscordUpload,
} from "#testFixtures/discordEmulator/types";
import { GatewayDispatchEvents, MessageFlags, MessageType } from "discord-api-types/v10";
import { Array, Either, Option } from "effect";
import { withBits } from "#testFixtures/discordEmulator/bits";
import {
  channelEvent,
  threadDeleteEvent,
  webhooksEvent,
} from "#testFixtures/discordEmulator/events";
import {
  addReaction,
  deleteMessage,
  hasReacted,
  parseEmoji,
  removeReaction,
  replaceMessage,
  reviseMessage,
  sendMessage,
} from "#testFixtures/discordEmulator/messages";
import {
  findChannel,
  findMessage,
  findUser,
  findWebhook,
  followedBy,
  transition,
} from "#testFixtures/discordEmulator/state";
import { openThread, reviseThread } from "#testFixtures/discordEmulator/threads";

export interface DiscordEmulatorPostOptions {
  readonly as: string;
  readonly channelId: string;
  readonly content: string;
  readonly replyToId?: string;
  readonly uploads?: ReadonlyArray<EmulatedDiscordUpload>;
}

export interface DiscordEmulatorMessageTarget {
  readonly channelId: string;
  readonly messageId: string;
}

export interface DiscordEmulatorEditOptions extends DiscordEmulatorMessageTarget {
  readonly content: string;
  readonly embeds?: ReadonlyArray<unknown>;
}

export interface DiscordEmulatorBulkRemoveOptions {
  readonly channelId: string;
  readonly messageIds: ReadonlyArray<string>;
}

export interface DiscordEmulatorReactOptions extends DiscordEmulatorMessageTarget {
  readonly as: string;
  readonly emoji: string;
}

export interface DiscordEmulatorStartThreadOptions extends DiscordEmulatorMessageTarget {
  readonly as: string;
  readonly name: string;
}

export interface DiscordEmulatorCreatePostOptions {
  readonly as: string;
  readonly channelId: string;
  readonly name: string;
  readonly content: string;
  readonly appliedTags?: ReadonlyArray<string>;
}

export interface DiscordEmulatorUpdateThreadOptions {
  readonly threadId: string;
  readonly name?: string;
  readonly archived?: boolean;
  readonly locked?: boolean;
}

const post =
  ({ as, channelId, content, replyToId, uploads }: DiscordEmulatorPostOptions) =>
  (state: DiscordEmulatorState) =>
    Either.gen(function* () {
      const channel = yield* findChannel(state, channelId);
      const author = yield* findUser(state, as);
      const referencedMessageId = yield* Option.match(Option.fromNullable(replyToId), {
        onNone: () => Either.right(Option.none<string>()),
        onSome: (messageId) =>
          Either.map(findMessage(state, { channelId, messageId }), ({ id }) => Option.some(id)),
      });

      return sendMessage(state, {
        channel,
        authorId: author.id,
        content,
        uploads,
        type: Option.isSome(referencedMessageId) ? MessageType.Reply : MessageType.Default,
        referencedMessageId,
      });
    });

const edit =
  ({ channelId, messageId, content, embeds }: DiscordEmulatorEditOptions) =>
  (state: DiscordEmulatorState) =>
    Either.map(findMessage(state, { channelId, messageId }), (message) =>
      reviseMessage(state, {
        message,
        content: Option.some(content),
        embeds: Option.fromNullable(embeds),
        components: Option.none(),
        allowedMentions: Option.none(),
      }),
    );

const remove =
  ({ channelId, messageId }: DiscordEmulatorMessageTarget) =>
  (state: DiscordEmulatorState) =>
    Either.map(findMessage(state, { channelId, messageId }), (message) =>
      deleteMessage(state, message),
    );

const removeMany =
  ({ channelId, messageIds }: DiscordEmulatorBulkRemoveOptions) =>
  (state: DiscordEmulatorState) =>
    Either.map(findChannel(state, channelId), (channel) => ({
      state: {
        ...state,
        messages: Array.filter(
          state.messages,
          (message) => !(message.channelId === channelId && Array.contains(messageIds, message.id)),
        ),
      },
      value: messageIds,
      dispatches: [
        {
          type: GatewayDispatchEvents.MessageDeleteBulk,
          data: { ids: messageIds, channel_id: channelId, guild_id: channel.guildId },
        },
      ],
    }));

const react =
  ({ as, channelId, messageId, emoji }: DiscordEmulatorReactOptions) =>
  (state: DiscordEmulatorState) =>
    Either.gen(function* () {
      const message = yield* findMessage(state, { channelId, messageId });
      const user = yield* findUser(state, as);
      const parsed = yield* parseEmoji(emoji);

      const change = { message, emoji: parsed, userId: user.id };

      return hasReacted(change) ? transition(state, message) : addReaction(state, change);
    });

const unreact =
  ({ as, channelId, messageId, emoji }: DiscordEmulatorReactOptions) =>
  (state: DiscordEmulatorState) =>
    Either.gen(function* () {
      const message = yield* findMessage(state, { channelId, messageId });
      const parsed = yield* parseEmoji(emoji);

      const change = { message, emoji: parsed, userId: as };

      return hasReacted(change) ? removeReaction(state, change) : transition(state, message);
    });

const startThread =
  ({ as, channelId, messageId, name }: DiscordEmulatorStartThreadOptions) =>
  (state: DiscordEmulatorState) =>
    Either.gen(function* () {
      const parent = yield* findChannel(state, channelId);
      const message = yield* findMessage(state, { channelId, messageId });

      return followedBy(
        openThread(state, { id: message.id, parent, name, ownerId: as }),
        (next, thread) =>
          followedBy(
            replaceMessage(next, {
              ...message,
              flags: withBits(message.flags, MessageFlags.HasThread),
            }),
            (flagged) => transition(flagged, thread),
          ),
      );
    });

const createPost =
  ({ as, channelId, name, content, appliedTags }: DiscordEmulatorCreatePostOptions) =>
  (state: DiscordEmulatorState) =>
    Either.map(findChannel(state, channelId), (parent) =>
      followedBy(openThread(state, { parent, name, ownerId: as, appliedTags }), (next, thread) =>
        followedBy(
          sendMessage(next, { id: thread.id, channel: thread, authorId: as, content }),
          (sent, message) => transition(sent, { thread, message }),
        ),
      ),
    );

const updateThread =
  ({ threadId, name, archived, locked }: DiscordEmulatorUpdateThreadOptions) =>
  (state: DiscordEmulatorState) =>
    Either.map(findChannel(state, threadId), (thread) =>
      reviseThread(state, {
        thread,
        name: Option.fromNullable(name),
        archived: Option.fromNullable(archived),
        locked: Option.fromNullable(locked),
        appliedTags: Option.none(),
      }),
    );

const deleteChannel = (channelId: string) => (state: DiscordEmulatorState) =>
  Either.map(findChannel(state, channelId), (channel) => {
    const gone = (id: string, parentId: Option.Option<string>) =>
      id === channel.id || Option.contains(parentId, channel.id);
    const removedIds = Array.filterMap(state.channels, ({ id, parentId }) =>
      gone(id, parentId) ? Option.some(id) : Option.none(),
    );
    const next = {
      ...state,
      channels: Array.filter(state.channels, ({ id, parentId }) => !gone(id, parentId)),
      messages: Array.filter(
        state.messages,
        (message) => !Array.contains(removedIds, message.channelId),
      ),
      webhooks: Array.filter(state.webhooks, (webhook) => webhook.channelId !== channel.id),
    };

    return {
      state: next,
      value: channel,
      dispatches: [
        Option.match(channel.thread, {
          onNone: () => channelEvent({ type: GatewayDispatchEvents.ChannelDelete, state, channel }),
          onSome: () => threadDeleteEvent(channel),
        }),
      ],
    };
  });

const deleteWebhook = (webhookId: string) => (state: DiscordEmulatorState) =>
  Either.map(findWebhook(state, webhookId), (webhook) => ({
    state: { ...state, webhooks: Array.filter(state.webhooks, ({ id }) => id !== webhookId) },
    value: webhook,
    dispatches: [webhooksEvent(webhook.guildId, webhook.channelId)],
  }));

export const makeActions = ({ perform }: DiscordEmulatorStore) => ({
  post: (options: DiscordEmulatorPostOptions) => perform(post(options)),
  edit: (options: DiscordEmulatorEditOptions) => perform(edit(options)),
  remove: (options: DiscordEmulatorMessageTarget) => perform(remove(options)),
  removeMany: (options: DiscordEmulatorBulkRemoveOptions) => perform(removeMany(options)),
  react: (options: DiscordEmulatorReactOptions) => perform(react(options)),
  unreact: (options: DiscordEmulatorReactOptions) => perform(unreact(options)),
  startThread: (options: DiscordEmulatorStartThreadOptions) => perform(startThread(options)),
  createPost: (options: DiscordEmulatorCreatePostOptions) => perform(createPost(options)),
  updateThread: (options: DiscordEmulatorUpdateThreadOptions) => perform(updateThread(options)),
  deleteChannel: (channelId: string) => perform(deleteChannel(channelId)),
  deleteWebhook: (webhookId: string) => perform(deleteWebhook(webhookId)),
});
