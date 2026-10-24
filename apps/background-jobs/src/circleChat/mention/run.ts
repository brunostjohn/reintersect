import type { AgentMentionPayload } from "#jobDefinitions/circleChatAgentMention";
import { Effect, Either } from "effect";
import { withAgentTyping } from "#circleAgent/typing";
import { schedulePlacementFollowUps } from "#circleChat/jobs/followUps";
import { fileAgentMention } from "#circleChat/mention/file";
import { openCircle } from "#circleChat/place/circle";
import { CircleChatScheduling } from "#circleChat/scheduling";

export type { AgentMentionPayload };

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

  const requestKey = agentMentionRequestKey(messageId);

  yield* fileAgentMention({
    circle: opened.right,
    messageId,
    triggeredByMemberId,
    requestKey,
  }).pipe(
    Effect.flatMap((filed) =>
      Effect.transposeMapOption(filed, ({ postId, followUps }) =>
        Effect.all(
          [
            scheduling.agentTurn({
              postId,
              sourceReplyId: messageId,
              triggeredByMemberId,
              mode: "explicit",
              repliesToId: null,
            }),
            schedulePlacementFollowUps({ teamId, requestKey, followUps }),
          ],
          { discard: true },
        ),
      ),
    ),
    withAgentTyping({
      scopes: [{ kind: "circle", teamId }],
      orgId: opened.right.organizationId,
      turnId: requestKey,
    }),
  );
});
