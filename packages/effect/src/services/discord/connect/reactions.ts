import type { DiscordMessageOptions } from "#services/discord/types";
import type { DiscordConnectClient, DiscordReactionOptions } from "./types";
import { Routes } from "discord-api-types/v10";
import { Effect } from "effect";
import { emojiSegment } from "./body";
import { botExecute } from "./client";

export const makeReactions = (client: DiscordConnectClient) => ({
  addOwnReaction: Effect.fn("discord.connect.addOwnReaction")(function* ({
    channelId,
    messageId,
    emoji,
  }: DiscordReactionOptions) {
    yield* Effect.annotateCurrentSpan("discord.channel_id", channelId);

    yield* botExecute(client, {
      operation: "addOwnReaction",
      method: "put",
      route: Routes.channelMessageOwnReaction(channelId, messageId, emojiSegment(emoji)),
    });
  }),
  removeOwnReaction: Effect.fn("discord.connect.removeOwnReaction")(function* ({
    channelId,
    messageId,
    emoji,
  }: DiscordReactionOptions) {
    yield* Effect.annotateCurrentSpan("discord.channel_id", channelId);

    yield* botExecute(client, {
      operation: "removeOwnReaction",
      method: "delete",
      route: Routes.channelMessageOwnReaction(channelId, messageId, emojiSegment(emoji)),
    });
  }),
  pinMessage: Effect.fn("discord.connect.pinMessage")(function* ({
    channelId,
    messageId,
  }: DiscordMessageOptions) {
    yield* Effect.annotateCurrentSpan("discord.channel_id", channelId);

    yield* botExecute(client, {
      operation: "pinMessage",
      method: "put",
      route: Routes.channelMessagesPin(channelId, messageId),
    });
  }),
  unpinMessage: Effect.fn("discord.connect.unpinMessage")(function* ({
    channelId,
    messageId,
  }: DiscordMessageOptions) {
    yield* Effect.annotateCurrentSpan("discord.channel_id", channelId);

    yield* botExecute(client, {
      operation: "unpinMessage",
      method: "delete",
      route: Routes.channelMessagesPin(channelId, messageId),
    });
  }),
});
