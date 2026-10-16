import { Effect, Either, Schema } from "effect";
import { schedulePlacementFollowUps } from "#circleChat/jobs/followUps";
import { fileAgentMention } from "#circleChat/mention/file";
import { openCircle } from "#circleChat/place/circle";
import { CircleChatScheduling } from "#circleChat/scheduling";

export const AgentMentionPayload = Schema.Struct({
  teamId: Schema.String,
  messageId: Schema.String,
  triggeredByMemberId: Schema.String,
  reason: Schema.Literal("mention", "inlineReply"),
});

export type AgentMentionPayload = typeof AgentMentionPayload.Type;

export const agentMentionRequestKey = (messageId: string) =>
  `circle-chat-agent-mention-${messageId}`;

export const runAgentMention = Effect.fn("circleChat.mention.run")(function* ({
  teamId,
  messageId,
  triggeredByMemberId,
  reason,
}: AgentMentionPayload) {
  const scheduling = yield* CircleChatScheduling;

  yield* Effect.annotateCurrentSpan({ "circle_chat.agent_mention.reason": reason });

  const opened = yield* openCircle(teamId);

  if (Either.isLeft(opened)) return;

  const filed = yield* fileAgentMention({
    circle: opened.right,
    messageId,
    triggeredByMemberId,
    requestKey: agentMentionRequestKey(messageId),
  });

  yield* Effect.transposeMapOption(filed, ({ postId, followUps }) =>
    Effect.all(
      [
        scheduling.agentTurn({
          postId,
          sourceReplyId: messageId,
          triggeredByMemberId,
          mode: "explicit",
          repliesToId: null,
        }),
        schedulePlacementFollowUps({
          teamId,
          requestKey: agentMentionRequestKey(messageId),
          followUps,
        }),
      ],
      { discard: true },
    ),
  );
});
