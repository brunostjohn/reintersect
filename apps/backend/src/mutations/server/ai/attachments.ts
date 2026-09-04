import type { ZeroMutationCtxLike } from "@reintersect/effect/services";
import { createId } from "@paralleldrive/cuid2";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import {
  areAttachmentsFinalizedFor,
  messageAttachmentAnalytics,
} from "@reintersect/zero/mutations";
import { Effect } from "effect";

export interface FinalizedAttachmentsOptions {
  readonly attachmentIds: readonly string[];
  readonly ownerId: string;
  readonly userMessageId: string;
}

export const finalizedAttachments = Effect.fn("ai.finalizedAttachments")(function* ({
  attachmentIds,
  ownerId,
  userMessageId,
}: FinalizedAttachmentsOptions) {
  const tx = yield* TransactionService;

  if (attachmentIds.length === 0) return [];

  const files = yield* tx.run(builder.fileUpload.where("id", "IN", attachmentIds));

  if (!areAttachmentsFinalizedFor({ files, attachmentIds, memberId: ownerId, userMessageId })) {
    return yield* new NotAllowedException({
      message: "One or more attachments are not finalized for this message.",
    });
  }

  return files;
});

interface CommitMessageAttachmentsOptions {
  readonly conversationId: string;
  readonly userMessageId: string;
  readonly attachmentIds: readonly string[];
  readonly ownerId: string;
  readonly now: number;
  readonly ctx: ZeroMutationCtxLike;
}

export const commitMessageAttachments = Effect.fn("ai.commitMessageAttachments")(function* ({
  conversationId,
  userMessageId,
  attachmentIds,
  ownerId,
  now,
  ctx,
}: CommitMessageAttachmentsOptions) {
  const tx = yield* TransactionService;
  const analytics = yield* AnalyticsService;

  if (attachmentIds.length === 0) return;

  const files = yield* finalizedAttachments({ attachmentIds, ownerId, userMessageId });

  yield* Effect.forEach(attachmentIds, (fileUploadId, position) =>
    tx.mutate.memberAgentConversationAttachment.insert({
      id: createId(),
      fileUploadId,
      userMessageId,
      assistantMessageId: null,
      position,
      createdAt: now,
    }),
  );

  yield* defer(
    analytics
      .sessionFromCtx(ctx)
      .capture(
        "agent_message_sent_with_attachments",
        messageAttachmentAnalytics({ files, conversationId, userMessageId }),
      ),
  );
});
