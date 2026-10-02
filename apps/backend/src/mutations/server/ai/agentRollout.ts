import type { ConversationType } from "@reintersect/database";
import { agentHarnessesEnabled } from "@reintersect/effect/services";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { Effect } from "effect";

export interface GuardAgentRolloutOptions {
  readonly conversationType: ConversationType;
  readonly orgId: string;
  readonly userId: string;
}

export const guardAgentRollout = Effect.fn("ai.guardAgentRollout")(function* ({
  conversationType,
  orgId,
  userId,
}: GuardAgentRolloutOptions) {
  if (conversationType === "reintersect") return;

  const enabled = yield* agentHarnessesEnabled({ orgId, userId });

  if (!enabled) {
    return yield* new NotAllowedException({
      message: `The agent-harnesses rollout flag is off for this member, so a ${conversationType} conversation cannot be created.`,
    });
  }
});
