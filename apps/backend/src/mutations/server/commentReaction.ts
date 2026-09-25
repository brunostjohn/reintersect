import { Cuid2Schema } from "@reintersect/effect/schema";
import { RecentActivity } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { commentReactionClientMutators } from "@reintersect/zero/mutations";
import { Effect, Schema } from "effect";
import { scheduleActivation } from "#marketing/scheduling";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { captureCommentReactionAdded } from "#mutations/server/reactionAnalytics";
import { requireWorkspaceReactionKey } from "#mutations/server/reactionKey";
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
      const activity = yield* RecentActivity;

      const createdAt = yield* clampCreatedAt(rawCreatedAt);
      const { kind } = yield* requireWorkspaceReactionKey({ emoji, ctx });

      yield* commentReactionClientMutators.create.effect({
        args: { emoji, commentId, id, createdAt },
        ctx,
      });

      yield* captureCommentReactionAdded({ commentId, ctx, emoji, emojiKind: kind });

      yield* defer(scheduleActivation("commentReaction", ctx.userId));
      yield* defer(
        activity.record(ctx.memberId, {
          kind: "reactionGiven",
          target: { type: "reply", id: commentId },
          emoji,
        }),
      );
    }),
  ),
};
