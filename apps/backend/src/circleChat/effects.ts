import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import type { CorrectionMadeOptions, MessageSentOptions } from "#circleChat/types";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { TransactionService } from "@reintersect/effect/clientServices";
import { AnalyticsService } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { builder } from "@reintersect/zero";
import { Array, Effect, Option, pipe } from "effect";
import {
  scheduleBindPostLinks,
  scheduleBindPostResources,
  schedulePostMemoryExtraction,
} from "#agentMemorySync";
import { scheduleChatAgentTurn } from "#circleChat/agentMention";
import { holdsReferences, scheduleChatMessageReferences } from "#circleChat/messageReferences";
import { scheduleMessageReferenceContexts } from "#circleChat/referenceContexts";
import { deferRunSteer } from "#circleChat/runSteer";
import { scheduleCircleChatStructuring } from "#circleChat/scheduling";
import { scheduleCommentSync, schedulePostSync } from "#meilisearchSync";
import { scheduleTopCommentersRecomputation } from "#mutations/server/comment.utils";
import { scheduleDocumentPollEffects } from "#mutations/server/documentPolls";
import { recordPostMentionEvents } from "#mutations/server/postMentions";
import { revalidateCorrectedPublicLinks } from "#publicLinks/messageLinks";

const NOTIFICATION_RETRY = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
} as const;

interface RecordFiledMessageOptions {
  readonly ctx: SessionCtx;
  readonly postId: string;
  readonly messageId: string;
  readonly content: JSONContent;
}

export const recordFiledMessage = Effect.fn("circleChat.recordFiledMessage")(function* ({
  ctx,
  postId,
  messageId,
  content,
}: RecordFiledMessageOptions) {
  yield* scheduleDocumentPollEffects({ content, postId, commentId: messageId, ctx });
  yield* recordPostMentionEvents({
    sourcePostId: postId,
    sourceCommentId: messageId,
    content,
    ctx,
  });
  yield* scheduleTopCommentersRecomputation(postId, {});
});

export const deferMessageSent = Effect.fn("circleChat.deferMessageSent")(function* ({
  ctx,
  teamId,
  messageId,
  postId,
  replyToMessageId,
  content,
  createdAt,
  eventId,
  attachmentCount,
  quoteCount,
  mentionedMemberIds,
}: MessageSentOptions) {
  const schedule = yield* BackgroundJobs;
  const analytics = yield* AnalyticsService;

  const filedPostId = Option.fromNullable(postId);
  const session = analytics.sessionFromCtx(ctx, { circleId: teamId });

  yield* defer(
    schedule("create-comment-notifications", {
      payload: { actorId: ctx.memberId, commentId: messageId, mentionedMemberIds },
      idempotencyKey: messageId,
      ...NOTIFICATION_RETRY,
    }),
    scheduleCommentSync(messageId),
    session.capture("circle_chat_message_sent", {
      message_id: messageId,
      filed: Option.isSome(filedPostId),
      has_inline_reply: replyToMessageId !== null,
      attachment_count: attachmentCount,
      quote_count: quoteCount,
    }),
  );
  yield* scheduleCircleChatStructuring({
    teamId,
    unfiledMessageIds: Option.isNone(filedPostId) ? [messageId] : [],
    filedMessageIds: Option.isSome(filedPostId) ? [messageId] : [],
    conversationIds: Option.toArray(filedPostId),
    activity: { id: eventId, occurredAt: createdAt },
  }).pipe(defer);
  yield* Option.match(filedPostId, {
    onNone: () =>
      defer(scheduleChatMessageReferences(messageId)).pipe(
        Effect.when(() => holdsReferences(content)),
      ),
    onSome: (filed) =>
      defer(
        schedulePostMemoryExtraction(filed),
        scheduleBindPostResources(filed),
        scheduleBindPostLinks({ postId: filed, trigger: "reply" }),
      ),
  });
  yield* defer(scheduleMessageReferenceContexts({ content, messageId, postId }));
  yield* deferRunSteer({
    postId,
    teamId,
    content,
    activity: { id: eventId, occurredAt: createdAt },
  });
  yield* scheduleChatAgentTurn({
    ctx,
    teamId,
    messageId,
    postId,
    replyToMessageId,
    content,
    createdAt,
  });
});

export const deferMessageEdited = Effect.fn("circleChat.deferMessageEdited")(function* (
  messageId: string,
) {
  const tx = yield* TransactionService;

  const [entry, message] = yield* Effect.all([
    tx.run(builder.circleStreamEntry.where("messageId", "=", messageId).one()),
    tx.run(builder.teamMessageBoardPostComment.where("id", "=", messageId).one()),
  ]);
  const edit = Option.all({
    entryId: Option.fromNullable(entry?.id),
    teamId: Option.fromNullable(entry?.teamId),
    editedAt: Option.fromNullable(message?.editedAt),
  });
  const filedPostId = Option.fromNullable(message?.postId);

  yield* Effect.transposeMapOption(edit, ({ entryId, teamId, editedAt }) =>
    scheduleCircleChatStructuring({
      teamId,
      unfiledMessageIds: [],
      conversationIds: Option.toArray(filedPostId),
      recheck: { placeRequestKey: `edit-${messageId}-${editedAt}`, messageIds: [messageId] },
      ...(Option.isNone(filedPostId) ? { smalltalkRewindEntryId: entryId } : {}),
    }).pipe(defer),
  );
});

export const deferCorrectionMade = Effect.fn("circleChat.deferCorrectionMade")(function* ({
  ctx,
  teamId,
  correctionId,
  kind,
  movedMessageIds,
  conversationIds,
}: CorrectionMadeOptions) {
  const analytics = yield* AnalyticsService;

  const session = analytics.sessionFromCtx(ctx, { circleId: teamId });
  const conversations = Array.dedupe(conversationIds);

  yield* defer(
    session.capture("circle_chat_correction_made", {
      correction_id: correctionId,
      kind,
      message_count: movedMessageIds.length,
    }),
    ...Array.map(movedMessageIds, (messageId) => scheduleCommentSync(messageId)),
    ...pipe(
      conversations,
      Array.flatMap((postId) => [
        schedulePostSync(postId),
        schedulePostMemoryExtraction(postId),
        scheduleBindPostResources(postId),
        scheduleBindPostLinks({ postId, trigger: "reply" }),
      ]),
    ),
  );
  yield* scheduleCircleChatStructuring({
    teamId,
    unfiledMessageIds: [],
    conversationIds: conversations,
  }).pipe(defer);
  yield* revalidateCorrectedPublicLinks({ postIds: conversations, messageIds: movedMessageIds });
});

interface StatusChangeNotificationsOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly changeId: string;
}

export const deferStatusChangeNotifications = Effect.fn(
  "circleChat.deferStatusChangeNotifications",
)(function* (payload: StatusChangeNotificationsOptions) {
  const schedule = yield* BackgroundJobs;

  yield* defer(
    schedule("notify-conversation-status-change", {
      payload,
      idempotencyKey: payload.changeId,
      ...NOTIFICATION_RETRY,
    }),
  );
});
