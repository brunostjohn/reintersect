import { Cuid2Schema } from "@reintersect/effect/schema";
import { defer } from "@reintersect/effect/utils";
import { messageReactionClientMutators } from "@reintersect/zero/mutations";
import { Effect, Schema } from "effect";
import { scheduleActivation } from "#marketing/scheduling";
import { clampCreatedAt } from "#mutations/server/createdAt";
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
      const createdAt = yield* clampCreatedAt(rawCreatedAt);

      yield* messageReactionClientMutators.create.effect({
        args: { emoji, messageId, id, createdAt },
        ctx: { memberId, userId, ...restCtx },
      });

      yield* defer(scheduleActivation("dmReaction", userId));
    }),
  ),
};
