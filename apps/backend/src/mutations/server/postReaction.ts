import { Cuid2Schema } from "@reintersect/effect/schema";
import { defer } from "@reintersect/effect/utils";
import { Effect, Schema } from "effect";
import { scheduleActivation } from "@/marketing/scheduling";
import { postReactionClientMutators } from "@/mutations/client/postReaction";
import { capturePostReactionAdded } from "@/mutations/server/reactionAnalytics";
import { defineServerEffectMutator } from "@/zero/effect/server";

export const postReactionServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      postId: Schema.String,
      id: Cuid2Schema,
    }),
    Effect.fn("postReaction.create.server")(function* ({ args: { emoji, postId, id }, ctx }) {
      yield* postReactionClientMutators.create.effect({
        args: { emoji, postId, id },
        ctx,
      });

      yield* capturePostReactionAdded({ ctx, emoji, postId });

      yield* defer(scheduleActivation("postReaction", ctx.userId));
    }),
  ),
};
