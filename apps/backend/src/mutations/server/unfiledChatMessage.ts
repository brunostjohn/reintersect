import type { JSONContent } from "@tiptap/core";
import { BackgroundJobs, invalidatePublicLinks } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService, RecentActivity } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder, type SessionContext } from "@reintersect/zero";
import {
  commentClientMutators,
  commentSubtreeReplyIds,
  findLockedCircleMessage,
} from "@reintersect/zero/mutations";
import { Array, Clock, Effect, Option } from "effect";
import { scheduleReplyMemoryRetraction } from "#agentMemorySync";
import { announceDeletedHostBlocks, syncIntegrationBlockHost } from "#apps/blocks/hostSync";
import { scheduleChatEditAssistance } from "#circleChat/agentMention";
import { requireCircleChat } from "#circleChat/availability";
import { deferMessageEdited } from "#circleChat/effects";
import { scheduleChatMessageReferences } from "#circleChat/messageReferences";
import { scheduleCommentSync } from "#meilisearchSync";
import { validateQuotes } from "#mutations/server/quoteValidation";
import { deferEvidencePurge, evidenceRefsOf } from "#mutations/server/stories/evidencePurge";
import { messagePublicLinks } from "#publicLinks/messageLinks";
import { reconcileEditedVoiceMemos } from "#voiceMemos/write";
import { deleteAssociatedUploads, reassociateUploads } from "#zero/helpers/files";

interface DeletedReply {
  readonly authorId: string;
  readonly triggeredByMemberId: string | null;
}

export const replyDeletedBy = (reply: DeletedReply, memberId: string) => {
  if (reply.authorId === memberId) return "author";
  if (reply.triggeredByMemberId === memberId) return "triggering_member";

  return "circle_admin";
};

export const unfiledChatMessageTeam = Effect.fn("comment.unfiledChatMessageTeam.server")(function* (
  commentId: string,
) {
  const tx = yield* TransactionService;

  const message = yield* tx.run(
    builder.teamMessageBoardPostComment
      .where("id", "=", commentId)
      .where("postId", "IS", null)
      .one(),
  );

  return Option.flatMap(Option.fromNullable(message), ({ teamId }) => Option.fromNullable(teamId));
});

interface UnfiledChatMessageOptions {
  readonly id: string;
  readonly teamId: string;
  readonly ctx: SessionContext;
}

export const deleteUnfiledChatMessage = Effect.fn("comment.delete.unfiled.server")(function* ({
  id,
  teamId,
  ctx,
}: UnfiledChatMessageOptions) {
  const tx = yield* TransactionService;
  const schedule = yield* BackgroundJobs;
  const analytics = yield* AnalyticsService;

  const { comment } = yield* findLockedCircleMessage({ commentId: id, ctx });
  const affectedCommentIds = Array.dedupe([id, ...(yield* commentSubtreeReplyIds(id))]);
  const publicLinks = yield* tx.run(messagePublicLinks(affectedCommentIds));

  yield* scheduleReplyMemoryRetraction({
    commentId: id,
    organizationId: ctx.orgId,
    replyIds: affectedCommentIds,
  });
  yield* announceDeletedHostBlocks({ kind: "comments", ids: affectedCommentIds });
  yield* commentClientMutators.delete.effect({ args: { id }, ctx });
  yield* deleteAssociatedUploads("Comment", affectedCommentIds);

  const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

  yield* defer(
    schedule("remove-comment-subtree-artifacts", {
      payload: { commentIds: affectedCommentIds },
      idempotencyKey: id,
    }),
    session.capture("circle_chat_message_deleted", {
      message_id: id,
      deleted_by: replyDeletedBy(comment, ctx.memberId),
    }),
  );
  yield* defer(invalidatePublicLinks({ links: publicLinks }));
  yield* deferEvidencePurge({
    organizationId: ctx.orgId,
    refs: evidenceRefsOf("chatMessage", affectedCommentIds),
  });
});

interface EditUnfiledChatMessageOptions extends UnfiledChatMessageOptions {
  readonly content: JSONContent;
  readonly confirmedRemovedPollIds: ReadonlyArray<string> | undefined;
}

export const editUnfiledChatMessage = Effect.fn("comment.edit.unfiled.server")(function* ({
  id,
  teamId,
  ctx,
  content: submittedContent,
  confirmedRemovedPollIds,
}: EditUnfiledChatMessageOptions) {
  const activity = yield* RecentActivity;

  yield* requireCircleChat({ teamId, ctx });

  const { comment } = yield* findLockedCircleMessage({ commentId: id, ctx });
  const { content } = yield* validateQuotes({
    content: submittedContent,
    ctx,
    storedContent: comment.content as JSONContent,
  });

  yield* reconcileEditedVoiceMemos({
    host: { kind: "comment", id, teamId },
    previous: comment.content as JSONContent,
    next: content,
  });
  yield* commentClientMutators.edit.effect({
    args: { id, content, confirmedRemovedPollIds },
    ctx,
  });
  yield* syncIntegrationBlockHost({ kind: "comment", id }, ctx);
  yield* reassociateUploads(ctx.memberId, "Comment", id, content);
  yield* deferMessageEdited(id);

  const editedAt = yield* Clock.currentTimeMillis;

  yield* defer(scheduleCommentSync(id), scheduleChatMessageReferences(id));
  yield* scheduleChatEditAssistance({
    ctx,
    teamId,
    messageId: id,
    postId: null,
    replyToMessageId: comment.replyToMessageId,
    content,
    previousContent: comment.content as JSONContent,
    editedAt,
  });
  yield* defer(activity.record(ctx.memberId, { kind: "chatMessageEdited", messageId: id, teamId }));
});
