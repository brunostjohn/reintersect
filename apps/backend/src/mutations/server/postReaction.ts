import { Cuid2Schema } from "@reintersect/effect/schema";
import { RecentActivity } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { postReactionClientMutators } from "@reintersect/zero/mutations";
import { Effect, Schema } from "effect";
import { engageAppConversation } from "#appStreams/engagement";
import { scheduleActivation } from "#marketing/scheduling";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { capturePostReactionAdded } from "#mutations/server/reactionAnalytics";
import { requireWorkspaceReactionKey } from "#mutations/server/reactionKey";
import { defineServerEffectMutator } from "#zero/effect/server";

export const postReactionServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      postId: Schema.String,
      id: Cuid2Schema,
      createdAt: Schema.Int,
    }),
    Effect.fn("postReaction.create.server")(function* ({
      args: { emoji, postId, id, createdAt: rawCreatedAt },
      ctx,
    }) {
      const activity = yield* RecentActivity;

      const createdAt = yield* clampCreatedAt(rawCreatedAt);
      const { kind } = yield* requireWorkspaceReactionKey({ emoji, ctx });

      yield* postReactionClientMutators.create.effect({
        args: { emoji, postId, id, createdAt },
        ctx,
      });

      yield* engageAppConversation({ postId, signal: "reaction", subject: ctx });
      yield* capturePostReactionAdded({ ctx, emoji, emojiKind: kind, postId });

      yield* defer(scheduleActivation("postReaction", ctx.userId));
      yield* defer(
        activity.record(ctx.memberId, {
          kind: "reactionGiven",
          target: { type: "post", id: postId },
          emoji,
        }),
      );
    }),
  ),
};
