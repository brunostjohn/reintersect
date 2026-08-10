import { Cuid2Schema } from "@reintersect/effect/schema";
import { defer } from "@reintersect/effect/utils";
import { commentReactionClientMutators } from "@reintersect/zero/mutations";
import { Effect, Schema } from "effect";
import { scheduleActivation } from "#marketing/scheduling";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { captureCommentReactionAdded } from "#mutations/server/reactionAnalytics";
import { defineServerEffectMutator } from "#zero/effect/server";

export const commentReactionServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      commentId: Schema.String,
      id: Cuid2Schema,
      createdAt: Schema.Int,
    }),
    Effect.fn("commentReaction.create.server")(function* ({
      args: { emoji, commentId, id, createdAt: rawCreatedAt },
      ctx,
    }) {
      const createdAt = yield* clampCreatedAt(rawCreatedAt);

      yield* commentReactionClientMutators.create.effect({
        args: { emoji, commentId, id, createdAt },
        ctx,
      });

      yield* captureCommentReactionAdded({ commentId, ctx, emoji });

      yield* defer(scheduleActivation("commentReaction", ctx.userId));
    }),
  ),
};
