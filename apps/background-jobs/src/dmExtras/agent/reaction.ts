import type { AgentWriteMember } from "#circleAgent/writeTypes";
import { dmAgentReact } from "@reintersect/zero/mutations";
import { ServerZero } from "@reintersect/zero/server";
import { Clock, Effect } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";

export interface ReactInDmOptions {
  readonly turn: { readonly agentMessageId: string; readonly sourceMessageId: string };
  readonly member: AgentWriteMember;
  readonly partnerMemberId: string;
  readonly key: string;
}

export const reactInDm = Effect.fn("dmExtras.agent.react")(function* ({
  turn,
  member,
  partnerMemberId,
  key,
}: ReactInDmOptions) {
  const zero = yield* ServerZero;

  yield* Effect.annotateCurrentSpan({ "dm_agent.reaction_id": turn.agentMessageId });
  yield* ensureAgentActor;

  const createdAt = yield* Clock.currentTimeMillis;

  yield* zero.runMutator(dmAgentReact, {
    args: {
      id: turn.agentMessageId,
      messageId: turn.sourceMessageId,
      partnerMemberId,
      emoji: key,
      createdAt,
    },
    ctx: member,
  });
});
