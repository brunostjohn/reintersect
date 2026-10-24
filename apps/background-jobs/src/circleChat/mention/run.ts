import type { AgentMentionPayload } from "#jobDefinitions/circleChatAgentMention";
import { Effect, Either, Option } from "effect";
import { typingUntilHandOff } from "#circleAgent/typing";
import { schedulePlacementFollowUps } from "#circleChat/jobs/followUps";
import { fileAgentMention } from "#circleChat/mention/file";
import { agentMentionTyping } from "#circleChat/mention/typing";
import { openCircle } from "#circleChat/place/circle";
import { CircleChatScheduling } from "#circleChat/scheduling";

export type { AgentMentionPayload };

export const agentMentionRequestKey = (messageId: string) =>
  `circle-chat-agent-mention-${messageId}`;

const fileAndHandOff = Effect.fn("circleChat.mention.fileAndHandOff")(function* ({
  teamId,
  messageId,
  triggeredByMemberId,
}: AgentMentionPayload) {
  const scheduling = yield* CircleChatScheduling;

  const opened = yield* openCircle(teamId);

  if (Either.isLeft(opened)) return false;

  const requestKey = agentMentionRequestKey(messageId);

  const filed = yield* fileAgentMention({
    circle: opened.right,
    messageId,
    triggeredByMemberId,
    requestKey,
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
        schedulePlacementFollowUps({ teamId, requestKey, followUps }),
      ],
      { discard: true },
    ),
  );

  return Option.isSome(filed);
});

export const runAgentMention = Effect.fn("circleChat.mention.run")(function* (
  payload: AgentMentionPayload,
) {
  yield* Effect.annotateCurrentSpan({ "circle_chat.agent_mention.reason": payload.reason });

  const typing = yield* agentMentionTyping(payload);
  const handedOff = yield* Option.match(typing, {
    onNone: () => fileAndHandOff(payload),
    onSome: (target) => fileAndHandOff(payload).pipe(typingUntilHandOff(target)),
  });

  yield* Effect.annotateCurrentSpan({ "circle_chat.agent_mention.handed_off": handedOff });
});
