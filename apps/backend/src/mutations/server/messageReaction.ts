import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, decodeReactionKey, reactionEmojiKind } from "@reintersect/effect/schema";
import { AnalyticsService, RecentActivity } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { messageReactionClientMutators } from "@reintersect/zero/mutations";
import { Effect, Option, Schema } from "effect";
import { scheduleActivation } from "#marketing/scheduling";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { requireWorkspaceReactionKey } from "#mutations/server/reactionKey";
import { defineServerEffectMutator } from "#zero/effect/server";

export const messageReactionServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      messageId: Schema.String,
      id: Cuid2Schema,
      createdAt: Schema.Int,
    }),
    Effect.fn("messageReaction.create.server")(function* ({
      args: { emoji, messageId, id, createdAt: rawCreatedAt },
      ctx: { memberId, userId, ...restCtx },
    }) {
      const activity = yield* RecentActivity;

      const createdAt = yield* clampCreatedAt(rawCreatedAt);
      yield* requireWorkspaceReactionKey({ emoji, ctx: restCtx });

      yield* messageReactionClientMutators.create.effect({
        args: { emoji, messageId, id, createdAt },
        ctx: { memberId, userId, ...restCtx },
      });

      yield* defer(scheduleActivation("dmReaction", userId));
      yield* defer(
        activity.record(memberId, {
          kind: "reactionGiven",
          target: { type: "dm", id: messageId },
          emoji,
        }),
      );
    }),
  ),
  deleteAgent: defineServerEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      messageId: Schema.String,
    }),
    Effect.fn("messageReaction.deleteAgent.server")(function* ({
      args: { emoji, messageId },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      yield* messageReactionClientMutators.deleteAgent.effect({ args: { emoji, messageId }, ctx });

      const message = yield* tx
        .run(builder.memberChatMessage.where("id", "=", messageId).one())
        .pipe(Effect.andThen(Option.fromNullable));

      yield* defer(
        analytics.sessionFromCtx(ctx).capture("dm_agent_reaction_removed", {
          message_id: messageId,
          emoji,
          emoji_kind: reactionEmojiKind(decodeReactionKey(emoji)),
          by_message_author: message.fromMemberId === ctx.memberId,
        }),
      );
    }),
  ),
};
