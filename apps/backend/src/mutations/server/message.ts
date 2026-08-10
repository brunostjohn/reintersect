import { Notifications } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { TiptapContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { builder } from "@reintersect/zero";
import { messageClientMutators } from "@reintersect/zero/mutations";
import { Effect, Option, Schema } from "effect";
import { scheduleActivation } from "#marketing/scheduling";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { defineServerEffectMutator } from "#zero/effect/server";
import { associateUploads, deleteAssociatedUploads, reassociateUploads } from "#zero/helpers/files";

const conversationTailTime = Effect.fn("message.conversationTailTime.server")(function* (
  memberId: string,
  toMemberId: string,
) {
  const tx = yield* TransactionService;

  const newest = yield* tx
    .run(
      builder.memberChatMessage
        .where(({ and, cmp, or }) =>
          or(
            and(cmp("fromMemberId", "=", memberId), cmp("toMemberId", "=", toMemberId)),
            and(cmp("fromMemberId", "=", toMemberId), cmp("toMemberId", "=", memberId)),
          ),
        )
        .orderBy("createdAt", "desc")
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));

  return Option.map(newest, ({ createdAt }) => createdAt);
});

export const messageServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      content: TiptapContentSchema,
      toMemberId: Schema.String,
      id: Cuid2Schema,
      createdAt: Schema.Int,
      conversationId: Cuid2Schema,
      reverseConversationId: Cuid2Schema,
    }),
    Effect.fn("message.create.server")(function* ({
      args: {
        content,
        toMemberId,
        id,
        createdAt: rawCreatedAt,
        conversationId,
        reverseConversationId,
      },
      ctx,
    }) {
      const analytics = yield* AnalyticsService;
      const notify = yield* Notifications;
      const session = analytics.sessionFromCtx(ctx);

      const clamped = yield* clampCreatedAt(rawCreatedAt);
      const tail = yield* conversationTailTime(ctx.memberId, toMemberId);
      const createdAt = Option.match(tail, {
        onNone: () => clamped,
        onSome: (tailTime) => Math.max(clamped, tailTime + 1),
      });

      yield* messageClientMutators.create.effect({
        args: { content, toMemberId, id, createdAt, conversationId, reverseConversationId },
        ctx,
      });

      yield* associateUploads(ctx.memberId, "Message", id, content);

      yield* defer(
        notify("new-direct-message", {
          payload: { messageId: id },
          actorId: ctx.memberId,
          idempotencyKey: `message-${id}`,
        }),
      );

      yield* defer(
        session.capture("dm_sent", {
          message_id: id,
          target_member_id: toMemberId,
          $set_once: { first_dm_at: new Date() },
        }),
        scheduleActivation("sentDm", ctx.userId),
      );
    }),
  ),

  edit: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      content: TiptapContentSchema,
    }),
    Effect.fn("message.edit.server")(function* ({
      args: { id, content },
      ctx: { memberId, ...restCtx },
    }) {
      yield* messageClientMutators.edit.effect({
        args: { id, content },
        ctx: { memberId, ...restCtx },
      });

      yield* reassociateUploads(memberId, "Message", id, content);
    }),
  ),

  delete: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("message.delete.server")(function* ({ args: { id }, ctx: { memberId, ...restCtx } }) {
      yield* messageClientMutators.delete.effect({
        args: { id },
        ctx: { memberId, ...restCtx },
      });

      yield* deleteAssociatedUploads("Message", id);
    }),
  ),
};
