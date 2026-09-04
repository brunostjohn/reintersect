import {
  conversationNudgeClientMutators,
  DismissConversationNudgeArgsSchema,
} from "@reintersect/zero/mutations";
import { Clock, Effect } from "effect";
import { defineServerEffectMutator } from "#zero/effect/server";

export const conversationNudgeServerMutators = {
  dismiss: defineServerEffectMutator(
    DismissConversationNudgeArgsSchema,
    Effect.fn("conversationNudges.dismiss.server")(function* ({
      args: { postId, nudge, dismissedAt },
      ctx,
    }) {
      const now = yield* Clock.currentTimeMillis;

      yield* conversationNudgeClientMutators.dismiss.effect({
        args: { postId, nudge, dismissedAt: Math.min(dismissedAt, now) },
        ctx,
      });
    }),
  ),
};
