import type { JSONContent } from "@tiptap/core";
import { BackgroundJobs, invalidatePublicLinks } from "@reintersect/background-jobs";
import { decodeUlidTime, subtreeRange } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { looksLikeQuestion } from "@reintersect/effect/questionGrammar";
import { Cuid2Schema, UlidSchema } from "@reintersect/effect/schema";
import { AnalyticsService, RecentActivity } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { getMatchingNodes } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { TiptapContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { builder } from "@reintersect/zero";
import { inAccessibleTeamBySession } from "@reintersect/zero/helpers";
import {
  assertCommentDeletable,
  commentClientMutators,
  findLockedAccessiblePostWithTeam,
  findLockedCommentPost,
  lockPostMentionParticipants,
  MarkManyAsReadSchema,
} from "@reintersect/zero/mutations";
import { Array, Clock, Duration, Effect, Option, pipe, Schema } from "effect";
import {
  scheduleAnswerReplyQuestion,
  scheduleBindPostLinks,
  scheduleBindPostResources,
  schedulePostMemoryExtraction,
  scheduleReplyMemoryRetraction,
} from "#agentMemorySync";
import { replySharedAcrossConnection } from "#circleAgent/connection";
import { scheduleReplyAssistance } from "#circleAgent/schedule";
import { circleAgentTrigger, rejectAgentBlock } from "#circleAgent/trigger";
import { scheduleActivation } from "#marketing/scheduling";
import { scheduleCommentSync, schedulePostSync } from "#meilisearchSync";
import { getMentionNotificationRecipientIds } from "#mentions";
import { captureCallQuotesPosted } from "#mutations/server/callQuoteValidation";
import { scheduleTopCommentersRecomputation } from "#mutations/server/comment.utils";
import { clampEventArgs } from "#mutations/server/createdAt";
import { scheduleDocumentPollEffects } from "#mutations/server/documentPolls";
import { schedulePushNotificationDismissals } from "#mutations/server/notifications";
import { recordPostMentionEvents } from "#mutations/server/postMentions";
import { validateQuotes } from "#mutations/server/quoteValidation";
import { rejectInvalidTables } from "#mutations/server/tableValidation";
import { defineServerEffectMutator } from "#zero/effect/server";
import { associateUploads, deleteAssociatedUploads, reassociateUploads } from "#zero/helpers/files";

const TOP_COMMENTERS_LIMIT = 3;

interface DeletedReply {
  readonly authorId: string;
  readonly triggeredByMemberId: string | null;
}

const replyDeletedBy = (reply: DeletedReply, memberId: string) => {
  if (reply.authorId === memberId) return "author";
  if (reply.triggeredByMemberId === memberId) return "triggering_member";

  return "circle_admin";
};

export const commentServerMutators = {
  markManyAsRead: defineServerEffectMutator(
    MarkManyAsReadSchema,
    Effect.fn("comment.markManyAsRead.server")(function* ({ args, ctx }) {
      const ids = yield* findLockedAccessiblePostWithTeam({ postId: args.postId, ctx }).pipe(
        Effect.andThen(() => commentClientMutators.markManyAsRead.effect({ args, ctx })),
        Effect.catchTag("NoSuchElementException", () => Effect.succeed([])),
      );

      yield* schedulePushNotificationDismissals({ ids, userId: ctx.userId });
    }),
  ),
  setNotificationMute: defineServerEffectMutator(
    Schema.Struct({
      commentId: Schema.String,
      id: Cuid2Schema,
      notificationsMuted: Schema.Boolean,
    }),
    Effect.fn("comment.setNotificationMute.server")(function* ({ args, ctx }) {
      yield* commentClientMutators.setNotificationMute.effect({ args, ctx });
    }),
  ),
  delete: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
    }),
    Effect.fn("comment.delete.server")(function* ({ args: { id }, ctx }) {
      const schedule = yield* BackgroundJobs;
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;

      const { comment, post } = yield* findLockedCommentPost({ commentId: id, ctx });

      yield* assertCommentDeletable({ comment, post, ctx });

      const eventMaybe = yield* tx
        .run(builder.teamMessageBoardPostEvent.where("replyId", "=", id).one())
        .pipe(Effect.map(Option.fromNullable));
      const affectedCommentIds = yield* Option.match(eventMaybe, {
        onNone: () => Effect.succeed([id]),
        onSome: Effect.fn("comment.delete.subtreeIds.server")(function* (event) {
          const range = subtreeRange(event.sortPath);
          const children = yield* tx.run(
            builder.teamMessageBoardPostEvent
              .where("rootPostId", "=", comment.postId)
              .where("sortPath", ">=", range.min)
              .where("sortPath", "<=", range.max),
          );

          return pipe(
            children,
            Array.filterMap(({ replyId }) => Option.fromNullable(replyId)),
            Array.prepend(id),
            Array.dedupe,
          );
        }),
      });

      const publicLinks = yield* tx.run(
        builder.publicLink
          .where("postId", "=", comment.postId)
          .where(({ cmp, or }) =>
            or(cmp("kind", "=", "decision"), cmp("includeReplies", "=", true)),
          ),
      );

      yield* scheduleReplyMemoryRetraction({
        commentId: id,
        organizationId: ctx.orgId,
        replyIds: affectedCommentIds,
      });

      yield* commentClientMutators.delete.effect({ args: { id }, ctx });

      const authorInTop = yield* tx
        .run(
          builder.teamMessageBoardPostTopCommenter
            .where("postId", "=", comment.postId)
            .where("memberId", "=", comment.authorId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* deleteAssociatedUploads("Comment", affectedCommentIds);

      yield* scheduleTopCommentersRecomputation(comment.postId, {
        triggerNow: Option.isSome(authorInTop),
      });

      const session = analytics.sessionFromCtx(ctx, { circleId: post.teamId });

      yield* defer(
        schedule("remove-comment-subtree-artifacts", {
          payload: { commentIds: affectedCommentIds },
          idempotencyKey: id,
        }),
        session.capture("message_board_post_comment_deleted", {
          comment_id: id,
          post_id: comment.postId,
          deleted_by: replyDeletedBy(comment, ctx.memberId),
        }),
      );
      yield* defer(scheduleBindPostResources(comment.postId));
      yield* defer(scheduleBindPostLinks({ postId: comment.postId, trigger: "reply" }));
      yield* defer(invalidatePublicLinks({ links: publicLinks }));
    }),
  ),
  create: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      postId: Schema.String,
      content: TiptapContentSchema,
      repliesToId: Schema.optional(Schema.String),
      createdAt: Schema.Int,
      eventId: UlidSchema,
      threadSubscriberId: Cuid2Schema,
      postSubscriberId: Cuid2Schema,
      internal: Schema.optional(Schema.Boolean),
      internalDefault: Schema.optional(Schema.Boolean),
    }),
    Effect.fn("comment.create.server")(function* ({
      args: {
        id,
        postId,
        content: submittedContent,
        repliesToId,
        createdAt: rawCreatedAt,
        eventId: rawEventId,
        threadSubscriberId,
        postSubscriberId,
        internal,
        internalDefault,
      },
      ctx: { memberId, userId, orgId },
    }) {
      const tx = yield* TransactionService;
      const analytics = yield* AnalyticsService;
      const schedule = yield* BackgroundJobs;
      const activity = yield* RecentActivity;

      yield* rejectAgentBlock(submittedContent);
      yield* rejectInvalidTables(submittedContent);

      yield* lockPostMentionParticipants({
        sourcePostId: postId,
        content: submittedContent,
        ctx: { memberId, userId, orgId },
      });

      const { post: before, team } = yield* findLockedAccessiblePostWithTeam({
        postId,
        ctx: { memberId, userId, orgId },
      });

      const quotes = yield* validateQuotes({
        content: submittedContent,
        ctx: { memberId, userId, orgId },
      });
      const { content } = quotes;

      const tailEvent = yield* tx
        .run(
          builder.teamMessageBoardPostEvent
            .where("rootPostId", "=", postId)
            .orderBy("id", "desc")
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      const { createdAt, eventId } = yield* clampEventArgs({
        eventId: rawEventId,
        createdAt: rawCreatedAt,
        floorMs: Math.max(
          Option.match(tailEvent, {
            onNone: () => 0,
            onSome: (event) => decodeUlidTime(event.id),
          }),
          team.latestActivityId === null ? 0 : decodeUlidTime(team.latestActivityId),
        ),
      });

      yield* commentClientMutators.create.effect({
        args: {
          id,
          postId,
          content,
          repliesToId,
          createdAt,
          eventId,
          threadSubscriberId,
          postSubscriberId,
          internal,
        },
        ctx: { memberId, userId, orgId },
      });

      yield* scheduleDocumentPollEffects({
        content,
        postId,
        commentId: id,
        ctx: { memberId, userId, orgId },
      });

      yield* recordPostMentionEvents({
        sourcePostId: postId,
        sourceCommentId: id,
        content,
        ctx: { memberId, userId, orgId },
      });

      const threadRoot = yield* Option.match(Option.fromNullable(repliesToId), {
        onNone: () => Effect.succeedNone,
        onSome: (rootId) =>
          tx
            .run(
              builder.teamMessageBoardPostComment.where("id", "=", rootId).related("author").one(),
            )
            .pipe(
              Effect.andThen(Option.fromNullable),
              Effect.andThen((root) =>
                Option.map(Option.fromNullable(root.author), (author) => ({
                  id: root.id,
                  authorKind: author.kind,
                  content: root.content as JSONContent,
                })),
              ),
              Effect.asSome,
            ),
      });

      const topCommenterCount = yield* tx
        .run(builder.teamMessageBoardPostTopCommenter.where("postId", "=", postId))
        .pipe(Effect.map((rows) => rows.length));

      yield* scheduleTopCommentersRecomputation(postId, {
        triggerNow: topCommenterCount < TOP_COMMENTERS_LIMIT,
      });

      const post = yield* tx
        .run(
          inAccessibleTeamBySession({
            memberId,
            userId,
            orgId,
          })(builder.teamMessageBoardPost)
            .where("id", "=", postId)
            .related("author")
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));
      const reply = yield* tx
        .run(builder.teamMessageBoardPostComment.where("id", "=", id).one())
        .pipe(Effect.andThen(Option.fromNullable));
      const sharedAcrossConnection = yield* replySharedAcrossConnection({
        teamId: post.teamId,
        internal: reply.internal,
        rootAuthorKind: Option.map(Option.fromNullable(post.author), ({ kind }) => kind),
        parentAuthorKind: Option.map(threadRoot, ({ authorKind }) => authorKind),
      });
      const trigger = circleAgentTrigger({
        kind: "reply",
        id,
        authorKind: "member",
        content,
        threadRoot,
        sharedAcrossConnection,
      });

      const session = analytics.sessionFromCtx(
        { memberId, userId, orgId },
        { circleId: post.teamId },
      );
      const mentionedMemberIds = getMentionNotificationRecipientIds(content);
      const activationEvent = repliesToId ? "subreply" : "reply";
      const plainText = yield* convertToPlainText("comments", content);
      const internalDefaultOutcome = Option.liftPredicate(
        reply.internal,
        () => internalDefault === true,
      ).pipe(Option.map((kept) => (kept ? "kept" : "switched_off")));

      yield* defer(
        schedule("create-comment-notifications", {
          payload: {
            actorId: memberId,
            commentId: id,
            mentionedMemberIds,
            repliesToId,
          },
          idempotencyKey: id,
          attempts: 3,
          backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
        }),
        session.capture("message_board_post_comment_created", {
          comment_id: id,
          post_id: postId,
          quote_count: quotes.count,
          table_count: getMatchingNodes(content, "table").length,
          video_moment_count: getMatchingNodes(content, "videoMoment").length,
          ...Option.match(trigger, {
            onNone: () => ({}),
            onSome: ({ mode }) => ({ circle_agent_trigger: mode }),
          }),
          ...Option.match(internalDefaultOutcome, {
            onNone: () => ({}),
            onSome: (outcome) => ({ internal_default: outcome }),
          }),
          $set_once: { first_comment_at: new Date() },
        }),
        scheduleActivation(activationEvent, userId),
        captureCallQuotesPosted({
          session,
          messageId: id,
          destination: "conversation",
          participantKind: "member",
          callQuotes: quotes.callQuotes,
        }),
      );
      yield* session.capture("internal_reply_created", { target_circle_id: post.teamId }).pipe(
        defer,
        Effect.when(() => reply.internal),
      );
      yield* scheduleCommentSync(id).pipe(defer);
      yield* schedulePostMemoryExtraction(postId).pipe(defer);
      yield* scheduleBindPostResources(postId).pipe(defer);
      yield* scheduleBindPostLinks({ postId, trigger: "reply" }).pipe(defer);
      yield* scheduleReplyAssistance({
        trigger,
        member: { memberId, orgId, userId },
        postId,
        replyId: id,
        plainText,
        updatedAt: createdAt,
      }).pipe(defer);
      yield* defer(
        activity.record(memberId, {
          kind: "replyCreated",
          replyId: id,
          postId,
          parentReplyId: repliesToId,
        }),
      );

      const promotion = Option.all({
        appStreamId: Option.fromNullable(post.appStreamId),
        promotedAt: Option.fromNullable(post.promotedAt),
      }).pipe(
        Option.filter(() => before.promotedAt === null && post.promotedByMemberId === memberId),
      );

      yield* Option.match(promotion, {
        onNone: () => Effect.void,
        onSome: ({ appStreamId, promotedAt }) =>
          defer(
            schedulePostSync(postId),
            session.capture("app_conversation_promoted", {
              stream_id: appStreamId,
              conversation_id: postId,
              via: "reply",
              minutes_since_created: Math.floor(
                Duration.toMinutes(Duration.millis(promotedAt - post.createdAt)),
              ),
            }),
          ),
      });

      yield* associateUploads(memberId, "Comment", id, content);
    }),
  ),

  edit: defineServerEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      content: TiptapContentSchema,
      confirmedRemovedPollIds: Schema.optional(Schema.Array(Schema.String)),
    }),
    Effect.fn("comment.edit.server")(function* ({
      args: { id, content: submittedContent, confirmedRemovedPollIds },
      ctx: { memberId, ...restCtx },
    }) {
      const activity = yield* RecentActivity;

      yield* rejectAgentBlock(submittedContent);
      yield* rejectInvalidTables(submittedContent);

      const { comment } = yield* findLockedCommentPost({
        commentId: id,
        ctx: { memberId, ...restCtx },
      });

      const { content } = yield* validateQuotes({
        content: submittedContent,
        ctx: { memberId, ...restCtx },
        storedContent: comment.content as JSONContent,
      });

      yield* lockPostMentionParticipants({
        sourcePostId: comment.postId,
        content,
        ctx: { memberId, ...restCtx },
      });

      yield* commentClientMutators.edit.effect({
        args: { id, content, confirmedRemovedPollIds },
        ctx: { memberId, ...restCtx },
      });

      yield* scheduleDocumentPollEffects({
        content,
        storedContent: comment.content as JSONContent,
        postId: comment.postId,
        commentId: id,
        ctx: { memberId, ...restCtx },
      });

      yield* recordPostMentionEvents({
        sourcePostId: comment.postId,
        sourceCommentId: id,
        content,
        ctx: { memberId, ...restCtx },
      });

      yield* reassociateUploads(memberId, "Comment", id, content);

      const editedAt = yield* Clock.currentTimeMillis;
      const plainText = yield* convertToPlainText("comments", content);

      yield* defer(scheduleCommentSync(id));
      yield* defer(schedulePostMemoryExtraction(comment.postId));
      yield* defer(scheduleBindPostResources(comment.postId));
      yield* defer(scheduleBindPostLinks({ postId: comment.postId, trigger: "reply" }));
      yield* scheduleAnswerReplyQuestion({ replyId: id, updatedAt: editedAt }).pipe(
        defer,
        Effect.when(() => looksLikeQuestion(plainText)),
      );
      yield* defer(activity.record(memberId, { kind: "replyEdited", replyId: id }));
    }),
  ),
};
