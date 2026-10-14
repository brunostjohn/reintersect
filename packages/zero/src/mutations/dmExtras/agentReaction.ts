import { TransactionService } from "@reintersect/effect/clientServices";
import { CIRCLE_AGENT_ACTOR_ID, Cuid2Schema } from "@reintersect/effect/schema";
import { Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { directMessagesBetween } from "#mutations/message.utils";

export const DmAgentReactArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  messageId: Schema.String,
  partnerMemberId: Schema.String,
  emoji: Schema.NonEmptyString,
  createdAt: Schema.Int,
});

export const dmAgentReact = defineEffectMutator(
  DmAgentReactArgsSchema,
  Effect.fn("dmExtras.dmAgentReact")(function* ({
    args: { id, messageId, partnerMemberId, emoji, createdAt },
    ctx,
  }) {
    const tx = yield* TransactionService;

    const replayed = yield* tx.run(builder.dmAgentReaction.where("id", "=", id).one());

    if (replayed !== undefined) return { created: false };

    yield* tx
      .run(
        directMessagesBetween({ memberId: ctx.memberId, partnerId: partnerMemberId })
          .where("id", "=", messageId)
          .where("kind", "=", "message")
          .one(),
      )
      .pipe(Effect.andThen(Option.fromNullable));

    const duplicate = yield* tx.run(
      builder.dmAgentReaction
        .where("messageId", "=", messageId)
        .where("actorId", "=", CIRCLE_AGENT_ACTOR_ID)
        .where("emoji", "=", emoji)
        .one(),
    );

    if (duplicate !== undefined) return { created: false };

    yield* tx.mutate.dmAgentReaction.insert({
      id,
      messageId,
      actorId: CIRCLE_AGENT_ACTOR_ID,
      emoji,
      createdAt,
      updatedAt: createdAt,
    });

    return { created: true };
  }),
);
