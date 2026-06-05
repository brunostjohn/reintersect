import { Cuid2Schema } from "@reintersect/effect/schema";
import { defer } from "@reintersect/effect/utils";
import { Effect, Schema } from "effect";
import { scheduleActivation } from "@/marketing/scheduling";
import { messageReactionClientMutators } from "@/mutations/client/messageReaction";
import { defineServerEffectMutator } from "@/zero/effect/server";

export const messageReactionServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      emoji: Schema.String,
      messageId: Schema.String,
      id: Cuid2Schema,
    }),
    Effect.fn("messageReaction.create.server")(function* ({
      args: { emoji, messageId, id },
      ctx: { memberId, userId, ...restCtx },
    }) {
      yield* messageReactionClientMutators.create.effect({
        args: { emoji, messageId, id },
        ctx: { memberId, userId, ...restCtx },
      });

      yield* defer(scheduleActivation("dmReaction", userId));
    }),
  ),
};
