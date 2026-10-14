import type { SlackApiError, SlackTokenInvalidError } from "@reintersect/effect/errors";
import type { ChatConversationAnchor, ChatResolvedReaction } from "#connect/chat/types";
import type { SlackDeliveryContext, SlackThread } from "#connect/slack/types";
import { Slack } from "@reintersect/effect/services";
import { Effect, HashSet, Option } from "effect";
import { applyChatResolution, retractChatResolution } from "#connect/chat/resolution";
import { wantedBotReactions } from "#connect/reactions/slack";
import { isMessageGone, upsertBotMessage } from "#connect/slack/botMessage";
import { renderReopenedMessage, renderResolvedMessage } from "#connect/slack/resolutionMessage";
import { slackThread } from "#connect/slack/threads";
import { SLACK_RESOLVED_REACTION } from "#connect/slack/types";

interface SlackResolutionAnchor {
  readonly rootObjectId: string;
  readonly threadTs: string;
  readonly reactionTs: string;
}

const anchorOnThread = ({ rootObjectId, anchorTs }: SlackThread): SlackResolutionAnchor => ({
  rootObjectId,
  threadTs: anchorTs,
  reactionTs: anchorTs,
});

const anchorOnMessage = ({
  objectId,
  location,
}: ChatConversationAnchor): SlackResolutionAnchor => ({
  rootObjectId: objectId,
  threadTs: location.chatAnchorId ?? location.chatMessageId,
  reactionTs: location.chatMessageId,
});

const setResolvedReaction = Effect.fn("connect.slack.setResolvedReaction")(function* (
  context: SlackDeliveryContext,
  { conversation, present }: ChatResolvedReaction<SlackResolutionAnchor>,
) {
  const slack = yield* Slack;

  const logFailure = (error: SlackApiError | SlackTokenInvalidError) =>
    Effect.logWarning("Failed to update the resolved reaction in Slack", {
      error: error._tag,
      connectionId: context.connection.id,
    });
  const reaction = {
    token: context.token,
    channelId: context.channelId,
    ts: conversation.reactionTs,
    name: SLACK_RESOLVED_REACTION,
  };
  const kept = yield* Effect.if(present, {
    onTrue: () => Effect.succeed(false),
    onFalse: () =>
      wantedBotReactions({
        itemObjectId: conversation.rootObjectId,
        slackPeerId: context.targetPeer.id,
      }).pipe(Effect.map(HashSet.has(SLACK_RESOLVED_REACTION))),
  });

  yield* Effect.if(present, {
    onTrue: () => slack.reactionsAdd(reaction),
    onFalse: () => slack.reactionsRemove(reaction),
  }).pipe(
    Effect.catchTags({ SlackApiError: logFailure, SlackTokenInvalidError: logFailure }),
    Effect.unless(() => kept),
  );
});

export const applyResolutionToSlack = Effect.fn("connect.slack.applyResolution")(
  (context: SlackDeliveryContext) =>
    applyChatResolution({
      provider: "slack",
      context,
      conversation: (lookup) => Effect.map(slackThread(lookup), Option.map(anchorOnThread)),
      anchorOnMessage,
      renderResolved: renderResolvedMessage,
      renderReopened: renderReopenedMessage,
      upsert: ({ objectId, conversation, rendering, postable }) =>
        upsertBotMessage({
          context,
          objectId,
          threadTs: Option.map(conversation, ({ threadTs }) => threadTs),
          rendering,
          postable,
        }),
      setResolvedReaction: (reaction) => setResolvedReaction(context, reaction),
    }),
);

export const retractResolutionFromSlack = Effect.fn("connect.slack.retractResolution")(
  (context: SlackDeliveryContext) =>
    Effect.flatMap(Slack, (slack) =>
      retractChatResolution({
        context,
        anchorOnMessage,
        remove: ({ chatMessageId }) =>
          slack
            .deleteMessage({
              token: context.token,
              channelId: context.channelId,
              ts: chatMessageId,
            })
            .pipe(
              Effect.asVoid,
              Effect.catchIf(isMessageGone, () => Effect.void),
            ),
        setResolvedReaction: (reaction) => setResolvedReaction(context, reaction),
      }),
    ),
);
