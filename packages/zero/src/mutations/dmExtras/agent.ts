import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { NotAllowedException } from "#effect/errors";
import { directMessagesBetween } from "#mutations/message.utils";
import { insertDmRow } from "./rows.ts";

export const InsertDmAgentMessageArgsSchema = Schema.Struct({
  id: Cuid2Schema,
  turnId: Schema.String,
  fromMemberId: Schema.String,
  toMemberId: Schema.String,
  content: Schema.Any,
  replyToMessageId: Schema.NullOr(Schema.String),
  conversationId: Cuid2Schema,
  reverseConversationId: Cuid2Schema,
});

export const insertDmAgentMessage = defineEffectMutator(
  InsertDmAgentMessageArgsSchema,
  Effect.fn("dmExtras.insertDmAgentMessage")(function* ({
    args: {
      id,
      turnId,
      fromMemberId,
      toMemberId,
      content,
      replyToMessageId,
      conversationId,
      reverseConversationId,
    },
  }) {
    const tx = yield* TransactionService;

    const now = yield* Clock.currentTimeMillis;
    const existing = yield* tx.run(builder.memberChatMessage.where("id", "=", id).one());

    if (existing !== undefined) {
      if (
        existing.kind === "agent" &&
        existing.fromMemberId === fromMemberId &&
        existing.toMemberId === toMemberId
      ) {
        return id;
      }

      return yield* new NotAllowedException({ message: "That message id is already taken" });
    }

    if (fromMemberId === toMemberId) {
      return yield* new NotAllowedException({ message: "Reintersect answers between two people" });
    }

    yield* Effect.transposeMapOption(Option.fromNullable(replyToMessageId), (sourceId) =>
      tx
        .run(
          directMessagesBetween({ memberId: fromMemberId, partnerId: toMemberId })
            .where("id", "=", sourceId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable)),
    );

    yield* insertDmRow({
      id,
      kind: "agent",
      systemData: { type: "agent", turnId },
      content,
      fromMemberId,
      toMemberId,
      replyToMessageId,
      requestedAt: now,
      conversationId,
      reverseConversationId,
    });

    return id;
  }),
);
