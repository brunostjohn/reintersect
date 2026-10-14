import { Effect, Either, Option, Schema } from "effect";
import { schedulePlacementFollowUps } from "#circleChat/jobs/followUps";
import { type FiledMention, fileAgentMention } from "#circleChat/mention/file";
import { openCircle, withCircleLock } from "#circleChat/place/circle";
import { CircleChatScheduling } from "#circleChat/scheduling";

export const AgentMentionPayload = Schema.Struct({
  teamId: Schema.String,
  messageId: Schema.String,
  triggeredByMemberId: Schema.String,
  reason: Schema.Literal("mention", "inlineReply"),
});

export type AgentMentionPayload = typeof AgentMentionPayload.Type;

export class AgentMentionCircleBusyError extends Schema.TaggedError<AgentMentionCircleBusyError>()(
  "AgentMentionCircleBusyError",
  { teamId: Schema.String },
) {}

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

  const locked = yield* withCircleLock(
    teamId,
    Effect.gen(function* () {
      const opened = yield* openCircle(teamId);

      if (Either.isLeft(opened)) return Option.none<FiledMention>();

      return yield* fileAgentMention({
        circle: opened.right,
        messageId,
        triggeredByMemberId,
        requestKey: agentMentionRequestKey(messageId),
      });
    }),
  );

  if (Option.isNone(locked)) return yield* new AgentMentionCircleBusyError({ teamId });

  yield* Effect.transposeMapOption(locked.value, ({ postId, followUps }) =>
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
