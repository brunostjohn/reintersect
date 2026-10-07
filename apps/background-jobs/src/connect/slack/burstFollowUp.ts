import type { SlackApiError, SlackTokenInvalidError } from "@reintersect/effect/errors";
import type { ChatBurstFollowUp } from "#connect/chat/types";
import type { SlackBaseContext } from "#connect/slack/types";
import { Slack } from "@reintersect/effect/services";
import { Effect } from "effect";
import { runChatBurstFollowUp } from "#connect/chat/burstFollowUp";
import { SLACK_FOLLOW_REACTION } from "#connect/slack/types";
import { ConnectApplyRateLimitedError } from "#connect/types";

const addFollowReaction = Effect.fn("connect.slack.acknowledgeAnchor")(function* (
  { connection, slack }: SlackBaseContext,
  anchorTs: string,
) {
  const client = yield* Slack;

  const logFailure = (error: SlackApiError | SlackTokenInvalidError) =>
    Effect.logWarning("Failed to react to a Slack conversation", {
      error: error._tag,
      connectionId: connection.id,
    }).pipe(Effect.as(false));

  return yield* client
    .reactionsAdd({
      token: slack.token,
      channelId: slack.channelId,
      ts: anchorTs,
      name: SLACK_FOLLOW_REACTION,
    })
    .pipe(
      Effect.as(true),
      Effect.catchTags({
        SlackRateLimitedError: ({ retryAfterMs }) =>
          new ConnectApplyRateLimitedError({ retryAfterMs }),
        SlackApiError: logFailure,
        SlackTokenInvalidError: logFailure,
      }),
    );
});

export const runSlackBurstFollowUp = (context: SlackBaseContext, followUp: ChatBurstFollowUp) =>
  runChatBurstFollowUp({
    provider: "slack",
    chatPeerId: context.sourcePeer.id,
    followUp,
    addFollowReaction: (anchorTs) => addFollowReaction(context, anchorTs),
  });
