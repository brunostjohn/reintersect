import { Notifications } from "@reintersect/background-jobs";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { AnalyticsService, RecentActivity } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { hasNode } from "@reintersect/tiptap/isomorphic";
import { TiptapContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { messageClientMutators } from "@reintersect/zero/mutations";
import { Effect, Schema } from "effect";
import { scheduleActivation } from "#marketing/scheduling";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { defineServerEffectMutator } from "#zero/effect/server";
import { associateUploads, deleteAssociatedUploads, reassociateUploads } from "#zero/helpers/files";

const DirectMessageContentSchema = TiptapContentSchema.pipe(
  Schema.filter(
    (content) =>
      (content.type !== "poll" && !hasNode(content, "poll")) || "Polls belong in posts or replies",
  ),
);

export const messageServerMutators = {
  create: defineServerEffectMutator(
    Schema.Struct({
      content: DirectMessageContentSchema,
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
      const activity = yield* RecentActivity;

      const session = analytics.sessionFromCtx(ctx);
      const createdAt = yield* clampCreatedAt(rawCreatedAt);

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
      yield* defer(activity.record(ctx.memberId, { kind: "dmSent", messageId: id, toMemberId }));
    }),
  ),

  edit: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      content: DirectMessageContentSchema,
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
