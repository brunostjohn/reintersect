import type { DiscordMessageOptions } from "#services/discord/types";
import type {
  DiscordConnectClient,
  DiscordConnectMessagesOptions,
  DiscordCreateBotMessageOptions,
  DiscordCreatedForumPost,
  DiscordCreateForumPostOptions,
  DiscordEditBotMessageOptions,
  DiscordModifyThreadOptions,
  DiscordStartThreadOptions,
} from "./types";
import { Routes } from "discord-api-types/v10";
import { Effect, Option, Schema } from "effect";
import { DiscordMessageSchema } from "#services/discord/messageSchema";
import { DiscordCreatedMessageSchema } from "#services/discord/schema";
import { messageBody } from "./body";
import { isDiscordThreadAlreadyStarted } from "./classify";
import { botExecute, botRead, botSend } from "./client";
import {
  DiscordConnectChannelSchema,
  DiscordCreatedForumPostSchema,
  DiscordCreatedThreadSchema,
} from "./schema";

export const makeChannels = (client: DiscordConnectClient) => ({
  channel: Effect.fn("discord.connect.channel")(function* (channelId: string) {
    yield* Effect.annotateCurrentSpan("discord.channel_id", channelId);

    return yield* botRead(client, {
      operation: "channel",
      schema: DiscordConnectChannelSchema,
      route: Routes.channel(channelId),
    });
  }),
  messages: Effect.fn("discord.connect.messages")(function* ({
    channelId,
    limit,
    after,
    before,
  }: DiscordConnectMessagesOptions) {
    yield* Effect.annotateCurrentSpan("discord.channel_id", channelId);

    const messages = yield* botRead(client, {
      operation: "messages",
      schema: Schema.Array(DiscordMessageSchema),
      route: Routes.channelMessages(channelId),
      query: { limit, after, before },
    });
    yield* Effect.annotateCurrentSpan("discord.page_size", messages.length);

    return messages;
  }),
  message: Effect.fn("discord.connect.message")(function* ({
    channelId,
    messageId,
  }: DiscordMessageOptions) {
    yield* Effect.annotateCurrentSpan("discord.channel_id", channelId);

    return yield* botRead(client, {
      operation: "message",
      schema: DiscordMessageSchema,
      route: Routes.channelMessage(channelId, messageId),
    });
  }),
  createBotMessage: Effect.fn("discord.connect.createBotMessage")(function* ({
    channelId,
    ...message
  }: DiscordCreateBotMessageOptions) {
    yield* Effect.annotateCurrentSpan("discord.channel_id", channelId);

    return yield* botSend(client, {
      operation: "createBotMessage",
      schema: DiscordCreatedMessageSchema,
      method: "post",
      route: Routes.channelMessages(channelId),
      body: messageBody(message),
    });
  }),
  editBotMessage: Effect.fn("discord.connect.editBotMessage")(function* ({
    channelId,
    messageId,
    ...message
  }: DiscordEditBotMessageOptions) {
    yield* Effect.annotateCurrentSpan("discord.channel_id", channelId);

    return yield* botSend(client, {
      operation: "editBotMessage",
      schema: DiscordCreatedMessageSchema,
      method: "patch",
      route: Routes.channelMessage(channelId, messageId),
      body: messageBody(message),
    });
  }),
  deleteBotMessage: Effect.fn("discord.connect.deleteBotMessage")(function* ({
    channelId,
    messageId,
  }: DiscordMessageOptions) {
    yield* Effect.annotateCurrentSpan("discord.channel_id", channelId);

    yield* botExecute(client, {
      operation: "deleteBotMessage",
      method: "delete",
      route: Routes.channelMessage(channelId, messageId),
    });
  }),
  createForumPost: Effect.fn("discord.connect.createForumPost")(function* ({
    channelId,
    name,
    message,
    appliedTags,
  }: DiscordCreateForumPostOptions) {
    yield* Effect.annotateCurrentSpan("discord.channel_id", channelId);

    const post = yield* botSend(client, {
      operation: "createForumPost",
      schema: DiscordCreatedForumPostSchema,
      method: "post",
      route: Routes.threads(channelId),
      body: { name, message: messageBody(message), applied_tags: appliedTags },
    });

    return {
      threadId: post.id,
      messageId: Option.match(post.message, { onNone: () => post.id, onSome: ({ id }) => id }),
    } satisfies DiscordCreatedForumPost;
  }),
  startThreadFromMessage: Effect.fn("discord.connect.startThreadFromMessage")(function* ({
    channelId,
    messageId,
    name,
    autoArchiveMinutes,
  }: DiscordStartThreadOptions) {
    yield* Effect.annotateCurrentSpan("discord.channel_id", channelId);

    const thread = yield* botSend(client, {
      operation: "startThreadFromMessage",
      schema: DiscordCreatedThreadSchema,
      method: "post",
      route: Routes.threads(channelId, messageId),
      body: { name, auto_archive_duration: autoArchiveMinutes },
    }).pipe(Effect.catchIf(isDiscordThreadAlreadyStarted, () => Effect.succeed({ id: messageId })));

    return thread.id;
  }),
  modifyThread: Effect.fn("discord.connect.modifyThread")(function* ({
    threadId,
    archived,
    name,
  }: DiscordModifyThreadOptions) {
    yield* Effect.annotateCurrentSpan("discord.channel_id", threadId);

    yield* botExecute(client, {
      operation: "modifyThread",
      method: "patch",
      route: Routes.channel(threadId),
      body: { archived, name },
    });
  }),
});
