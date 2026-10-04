import { circleAgentMutators } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { Clock, Effect, Option } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import { AgentWriteAccessLostError, type ReactToSourceOptions } from "#circleAgent/writeTypes";

export const reactToSource = Effect.fn("circleAgent.reactToSource")(function* ({
  turn,
  member,
  key,
}: ReactToSourceOptions) {
  const zero = yield* ServerZero;

  const target = Option.match(Option.fromNullable(turn.sourceReplyId), {
    onNone: () => ({ target: "post" as const, targetId: turn.postId }),
    onSome: (replyId) => ({ target: "reply" as const, targetId: replyId }),
  });

  yield* Effect.annotateCurrentSpan({
    "circle_agent.post_id": turn.postId,
    "circle_agent.reaction_id": turn.agentReplyId,
    "circle_agent.reaction_target": target.target,
  });
  yield* ensureAgentActor;

  const lost = new AgentWriteAccessLostError({ postId: turn.postId, memberId: member.memberId });
  const createdAt = yield* Clock.currentTimeMillis;

  yield* zero
    .runMutator(circleAgentMutators.react, {
      args: { id: turn.agentReplyId, ...target, emoji: key, createdAt },
      ctx: member,
    })
    .pipe(
      Effect.catchTags({
        NoSuchElementException: () => lost,
        ConnectCircleReadOnlyError: () => lost,
      }),
    );
});
