import type { ChatResolvedReaction } from "#connect/chat/types";
import type { DiscordConversation, DiscordDeliveryContext } from "#connect/discord/types";
import { DiscordConnect } from "@reintersect/effect/services";
import { Effect, HashSet, Option } from "effect";
import { applyChatResolution } from "#connect/chat/resolution";
import { upsertDiscordBotMessage } from "#connect/discord/botMessage";
import { renderReopenedCard, renderResolvedCard } from "#connect/discord/cards";
import { ignoreDiscordFailure } from "#connect/discord/failures";
import { wantedDiscordBotReactions } from "#connect/discord/reactions";
import {
  discordConversation,
  discordMessageChannelId,
  discordMessageThreadId,
  withUnarchivedThread,
} from "#connect/discord/threads";
import { DISCORD_RESOLVED_REACTION } from "#connect/discord/types";

const setResolvedReaction = Effect.fn("connect.discord.setResolvedReaction")(function* (
  context: DiscordDeliveryContext,
  { conversation, present }: ChatResolvedReaction<DiscordConversation>,
) {
  const discord = yield* DiscordConnect;

  const anchor = {
    chatMessageId: conversation.anchorId,
    chatThreadId: Option.getOrNull(conversation.threadId),
  };
  const reaction = {
    channelId: discordMessageChannelId(context, anchor),
    messageId: conversation.anchorId,
    emoji: { name: DISCORD_RESOLVED_REACTION },
  };
  const kept = yield* Effect.if(present, {
    onTrue: () => Effect.succeed(false),
    onFalse: () =>
      wantedDiscordBotReactions({
        itemObjectId: conversation.rootObjectId,
        discordPeerId: context.targetPeer.id,
      }).pipe(Effect.map(HashSet.has(DISCORD_RESOLVED_REACTION))),
  });

  yield* Effect.if(present, {
    onTrue: () => discord.addOwnReaction(reaction),
    onFalse: () => discord.removeOwnReaction(reaction),
  }).pipe(
    withUnarchivedThread(discordMessageThreadId(context, anchor)),
    ignoreDiscordFailure("Failed to update the resolved reaction in Discord", {
      connectionId: context.connection.id,
    }),
    Effect.unless(() => kept),
  );
});

export const applyResolutionToDiscord = Effect.fn("connect.discord.applyResolution")(
  (context: DiscordDeliveryContext) =>
    applyChatResolution({
      provider: "discord",
      context,
      conversation: discordConversation,
      renderResolved: renderResolvedCard,
      renderReopened: renderReopenedCard,
      upsert: ({ objectId, conversation, rendering, postable }) =>
        upsertDiscordBotMessage({
          context,
          objectId,
          conversation,
          rootPostId: context.delivery.sourceRootId,
          rendering,
          postable,
        }),
      setResolvedReaction: (reaction) => setResolvedReaction(context, reaction),
    }),
);
