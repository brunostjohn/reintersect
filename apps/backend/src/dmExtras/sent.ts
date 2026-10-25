import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import type { PostedCallQuote } from "#mutations/server/callQuoteValidation";
import { Notifications } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService, RecentActivity } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { getUploadAssetIds } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { builder } from "@reintersect/zero";
import { Array, Effect, Option } from "effect";
import { syncIntegrationBlockHost } from "#apps/blocks/hostSync";
import { afterDirectMessageCreated } from "#dmExtras/hooks";
import { scheduleActivation } from "#marketing/scheduling";
import { captureCallQuotesPosted } from "#mutations/server/callQuoteValidation";
import { recordVoiceMemos } from "#voiceMemos/write";
import { associateUploads } from "#zero/helpers/files";

export interface DirectMessageSendOptions {
  readonly ctx: SessionCtx;
  readonly messageId: string;
  readonly toMemberId: string;
  readonly replyToMessageId: string | null;
  readonly content: JSONContent;
  readonly createdAt: number;
  readonly callQuotes: ReadonlyArray<PostedCallQuote>;
}

export const completeDirectMessageSend = Effect.fn("dmExtras.completeDirectMessageSend")(
  function* ({
    ctx,
    messageId,
    toMemberId,
    replyToMessageId,
    content,
    createdAt,
    callQuotes,
  }: DirectMessageSendOptions) {
    const tx = yield* TransactionService;
    const analytics = yield* AnalyticsService;
    const notify = yield* Notifications;
    const activity = yield* RecentActivity;

    const session = analytics.sessionFromCtx(ctx);

    yield* syncIntegrationBlockHost({ kind: "message", id: messageId }, ctx);

    const voiceMemos = yield* recordVoiceMemos({
      ctx,
      host: { kind: "message", id: messageId },
      content,
    });

    yield* associateUploads(ctx.memberId, "Message", messageId, content);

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
        payload: { messageId },
        actorId: ctx.memberId,
        idempotencyKey: `message-${messageId}`,
      }),
    );

    yield* defer(
      session.capture("dm_sent", {
        message_id: messageId,
        target_member_id: toMemberId,
        has_inline_reply: replyToMessageId !== null,
        attachment_count: Array.dedupe(getUploadAssetIds(content)).length,
        $set_once: { first_dm_at: new Date() },
      }),
      scheduleActivation("sentDm", ctx.userId),
      captureCallQuotesPosted({
        session,
        messageId,
        destination: "dm",
        participantKind: "member",
        callQuotes,
      }),
    );
    yield* defer(activity.record(ctx.memberId, { kind: "dmSent", messageId, toMemberId }));
    yield* defer(
      afterDirectMessageCreated({
        ctx,
        messageId,
        toMemberId,
        content,
        createdAt,
        inlineReplyToAgent,
        voiceMemos,
      }),
    );
  },
);
