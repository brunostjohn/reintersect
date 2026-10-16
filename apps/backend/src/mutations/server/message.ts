import type { JSONContent } from "@tiptap/core";
import { Notifications } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema } from "@reintersect/effect/schema";
import { AnalyticsService, RecentActivity } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { hasNode } from "@reintersect/tiptap/isomorphic";
import { getUploadAssetIds } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { TiptapContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { builder } from "@reintersect/zero";
import { messageClientMutators } from "@reintersect/zero/mutations";
import { Array, Effect, Option, Schema } from "effect";
import { announceDeletedHostBlocks, syncIntegrationBlockHost } from "#apps/blocks/hostSync";
import { recordDirectMessageDeleted } from "#dmExtras/history";
import {
  afterDirectMessageCreated,
  afterDirectMessageDeleted,
  afterDirectMessageEdited,
} from "#dmExtras/hooks";
import { scheduleActivation } from "#marketing/scheduling";
import { captureCallQuotesPosted } from "#mutations/server/callQuoteValidation";
import { clampCreatedAt } from "#mutations/server/createdAt";
import { validateDmQuotes } from "#mutations/server/dmQuoteValidation";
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
      replyToMessageId: Schema.optional(Schema.String),
    }),
    Effect.fn("message.create.server")(function* ({
      args: {
        content: submittedContent,
        toMemberId,
        id,
        createdAt: rawCreatedAt,
        conversationId,
        reverseConversationId,
        replyToMessageId,
      },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;
      const notify = yield* Notifications;
      const activity = yield* RecentActivity;

      const session = analytics.sessionFromCtx(ctx);
      const createdAt = yield* clampCreatedAt(rawCreatedAt);
      const { content, callQuotes } = yield* validateDmQuotes({
        content: submittedContent,
        partnerMemberId: toMemberId,
        ctx,
      });

      yield* messageClientMutators.create.effect({
        args: {
          content,
          toMemberId,
          id,
          createdAt,
          conversationId,
          reverseConversationId,
          replyToMessageId,
        },
        ctx,
      });

      yield* syncIntegrationBlockHost({ kind: "message", id }, ctx);

      yield* associateUploads(ctx.memberId, "Message", id, content);

      const agentTarget = yield* Effect.transposeMapOption(
        Option.fromNullable(replyToMessageId),
        (targetId) =>
          tx.run(
            builder.memberChatMessage.where("id", "=", targetId).where("kind", "=", "agent").one(),
          ),
      );
      const inlineReplyToAgent = Option.isSome(Option.flatMap(agentTarget, Option.fromNullable));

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
          has_inline_reply: replyToMessageId !== undefined,
          attachment_count: Array.dedupe(getUploadAssetIds(content)).length,
          $set_once: { first_dm_at: new Date() },
        }),
        scheduleActivation("sentDm", ctx.userId),
        captureCallQuotesPosted({
          session,
          messageId: id,
          destination: "dm",
          participantKind: "member",
          callQuotes,
        }),
      );
      yield* defer(activity.record(ctx.memberId, { kind: "dmSent", messageId: id, toMemberId }));
      yield* defer(
        afterDirectMessageCreated({
          ctx,
          messageId: id,
          toMemberId,
          content,
          createdAt,
          inlineReplyToAgent,
        }),
      );
    }),
  ),

  edit: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      content: DirectMessageContentSchema,
    }),
    Effect.fn("message.edit.server")(function* ({
      args: { id, content: submittedContent },
      ctx: { memberId, ...restCtx },
    }) {
      const tx = yield* TransactionService;

      const stored = yield* tx.run(
        builder.memberChatMessage.where("id", "=", id).where("fromMemberId", "=", memberId).one(),
      );
      const validated = yield* Effect.transposeMapOption(
        Option.fromNullable(stored),
        ({ content: storedContent, toMemberId }) =>
          validateDmQuotes({
            content: submittedContent,
            storedContent: storedContent as JSONContent,
            partnerMemberId: toMemberId,
            ctx: { memberId, ...restCtx },
          }),
      );
      const content = Option.match(validated, {
        onNone: () => submittedContent,
        onSome: (quotes) => quotes.content,
      });

      yield* messageClientMutators.edit.effect({
        args: { id, content },
        ctx: { memberId, ...restCtx },
      });

      yield* syncIntegrationBlockHost({ kind: "message", id }, { memberId, ...restCtx });

      yield* reassociateUploads(memberId, "Message", id, content);
      yield* defer(
        afterDirectMessageEdited({
          ctx: { memberId, ...restCtx },
          messageId: id,
          previousContent: Option.map(
            Option.fromNullable(stored),
            ({ content: storedContent }) => storedContent as JSONContent,
          ),
          content,
        }),
      );
    }),
  ),

  delete: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("message.delete.server")(function* ({ args: { id }, ctx: { memberId, ...restCtx } }) {
      yield* recordDirectMessageDeleted({
        messageId: id,
        organizationId: restCtx.orgId,
        actorId: memberId,
      });
      yield* announceDeletedHostBlocks({ kind: "message", id });
      yield* messageClientMutators.delete.effect({
        args: { id },
        ctx: { memberId, ...restCtx },
      });

      yield* deleteAssociatedUploads("Message", id);
      yield* defer(afterDirectMessageDeleted(id));
    }),
  ),
};
