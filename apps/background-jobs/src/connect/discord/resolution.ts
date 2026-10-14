import type { ChatConversationAnchor, ChatResolvedReaction } from "#connect/chat/types";
import type { DiscordConversation, DiscordDeliveryContext } from "#connect/discord/types";
import { DiscordConnect } from "@reintersect/effect/services";
import { Effect, HashSet, Option } from "effect";
import { applyChatResolution, retractChatResolution } from "#connect/chat/resolution";
import { isDiscordMessageGone, upsertDiscordBotMessage } from "#connect/discord/botMessage";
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

const anchorOnMessage = ({ objectId, location }: ChatConversationAnchor): DiscordConversation => ({
  rootObjectId: objectId,
  parentObjectId: objectId,
  anchorId: location.chatMessageId,
  threadId: Option.fromNullable(location.chatThreadId),
});

export const applyResolutionToDiscord = Effect.fn("connect.discord.applyResolution")(
  (context: DiscordDeliveryContext) =>
    applyChatResolution({
      provider: "discord",
      context,
      conversation: discordConversation,
      anchorOnMessage,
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

export const retractResolutionFromDiscord = Effect.fn("connect.discord.retractResolution")(
  (context: DiscordDeliveryContext) =>
    Effect.flatMap(DiscordConnect, (discord) =>
      retractChatResolution({
        context,
        anchorOnMessage,
        remove: (location) =>
          discord
            .deleteBotMessage({
              channelId: discordMessageChannelId(context, location),
              messageId: location.chatMessageId,
            })
            .pipe(
              withUnarchivedThread(discordMessageThreadId(context, location)),
              Effect.asVoid,
              Effect.catchIf(isDiscordMessageGone, () => Effect.void),
            ),
        setResolvedReaction: (reaction) => setResolvedReaction(context, reaction),
      }),
    ),
);
