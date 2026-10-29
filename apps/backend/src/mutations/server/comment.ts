import type { JSONContent } from "@tiptap/core";
import { BackgroundJobs, invalidatePublicLinks } from "@reintersect/background-jobs";
import { decodeUlidTime, subtreeRange } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, UlidSchema } from "@reintersect/effect/schema";
import { AnalyticsService, RecentActivity } from "@reintersect/effect/services";
import { defer } from "@reintersect/effect/utils";
import { getMatchingNodes } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { TiptapContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { builder } from "@reintersect/zero";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { inAccessibleTeamBySession, teamHead } from "@reintersect/zero/helpers";
import {
  assertCommentDeletable,
  CircleChatFlag,
  commentClientMutators,
  findLockedAccessiblePostWithTeam,
  findLockedCircleMessage,
  lockPostMentionParticipants,
  MarkManyAsReadSchema,
} from "@reintersect/zero/mutations";
import { Array, Clock, Duration, Effect, Option, pipe, Schema } from "effect";
import {
  scheduleBindPostLinks,
  scheduleBindPostResources,
  schedulePostMemoryExtraction,
  scheduleReplyMemoryRetraction,
} from "#agentMemorySync";
import { announceDeletedHostBlocks, syncIntegrationBlockHost } from "#apps/blocks/hostSync";
import { scheduleAppConversationEvents } from "#apps/events/schedule";
import { boardReplySource } from "#circleAgent/replySource";
import { scheduleReplyAssistance } from "#circleAgent/schedule";
import { circleAgentEditTrigger, circleAgentTrigger, rejectAgentBlock } from "#circleAgent/trigger";
import { scheduleChatEditAssistance } from "#circleChat/agentMention";
import { deferMessageEdited } from "#circleChat/effects";
import { circleChatEnabled, circleChatFlagHook } from "#circleChat/flag";
import { deferRunSteer } from "#circleChat/runSteer";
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
import { deferEvidencePurge, evidenceRefsOf } from "#mutations/server/stories/evidencePurge";
import { rejectInvalidTables } from "#mutations/server/tableValidation";
import {
  deleteUnfiledChatMessage,
  editUnfiledChatMessage,
  replyDeletedBy,
  unfiledChatMessageTeam,
} from "#mutations/server/unfiledChatMessage";
import { postMessagePublicLinks } from "#publicLinks/messageLinks";
import { scheduleVoiceMemos } from "#voiceMemos/schedule";
import { reconcileEditedVoiceMemos, recordVoiceMemos } from "#voiceMemos/write";
import { defineServerEffectMutator } from "#zero/effect/server";
import { associateUploads, deleteAssociatedUploads, reassociateUploads } from "#zero/helpers/files";

const TOP_COMMENTERS_LIMIT = 3;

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

      const unfiledTeamId = yield* unfiledChatMessageTeam(id);

      if (Option.isSome(unfiledTeamId)) {
        return yield* deleteUnfiledChatMessage({ id, teamId: unfiledTeamId.value, ctx });
      }

      const { comment, post: filedPost } = yield* findLockedCircleMessage({ commentId: id, ctx });
      const post = yield* filedPost;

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
              .where("rootPostId", "=", post.id)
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
        postMessagePublicLinks({ postId: post.id, messageIds: affectedCommentIds }),
      );

      yield* scheduleReplyMemoryRetraction({
        commentId: id,
        organizationId: ctx.orgId,
        replyIds: affectedCommentIds,
      });

      yield* announceDeletedHostBlocks({ kind: "comments", ids: affectedCommentIds });
      yield* commentClientMutators.delete.effect({ args: { id }, ctx });

      const authorInTop = yield* tx
        .run(
          builder.teamMessageBoardPostTopCommenter
            .where("postId", "=", post.id)
            .where("memberId", "=", comment.authorId)
            .one(),
        )
        .pipe(Effect.map(Option.fromNullable));

      yield* deleteAssociatedUploads("Comment", affectedCommentIds);

      yield* scheduleTopCommentersRecomputation(post.id, {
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
          post_id: post.id,
          deleted_by: replyDeletedBy(comment, ctx.memberId),
        }),
      );
      yield* defer(scheduleBindPostResources(post.id));
      yield* defer(scheduleBindPostLinks({ postId: post.id, trigger: "reply" }));
      yield* defer(invalidatePublicLinks({ links: publicLinks }));
      yield* deferEvidencePurge({
        organizationId: ctx.orgId,
        refs: evidenceRefsOf("chatMessage", affectedCommentIds),
      });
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

      const chatSurfaceEnabled = yield* circleChatEnabled({ orgId, userId });

      yield* lockPostMentionParticipants({
        sourcePostId: postId,
        content: submittedContent,
        ctx: { memberId, userId, orgId },
      });

      const { post: before, team } = yield* findLockedAccessiblePostWithTeam({
        postId,
        ctx: { memberId, userId, orgId },
      });

      if (before.mergedIntoPostId !== null) {
        return yield* new InvalidArgumentException({
          message: "That conversation was merged into another one",
          argumentName: "postId",
        });
      }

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
      const { latestActivityId } = teamHead(team);

      const { createdAt, eventId } = yield* clampEventArgs({
        eventId: rawEventId,
        createdAt: rawCreatedAt,
        floorMs: Math.max(
          Option.match(tailEvent, {
            onNone: () => 0,
            onSome: (event) => decodeUlidTime(event.id),
          }),
          latestActivityId === null ? 0 : decodeUlidTime(latestActivityId),
        ),
      });

      yield* commentClientMutators.create
        .effect({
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
        })
        .pipe(Effect.provideService(CircleChatFlag, circleChatFlagHook(chatSurfaceEnabled)));

      yield* syncIntegrationBlockHost({ kind: "comment", id }, { memberId, userId, orgId });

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
      const replySource = yield* boardReplySource({
        id,
        postId,
        content,
        internal: reply.internal,
        repliesToId,
      });
      const trigger = circleAgentTrigger(replySource);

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
      yield* deferRunSteer({
        postId,
        teamId: post.teamId,
        content,
        activity: { id: eventId, occurredAt: createdAt },
      });
      yield* defer(
        activity.record(memberId, {
          kind: "replyCreated",
          replyId: id,
          postId,
          parentReplyId: repliesToId,
        }),
      );
      yield* scheduleAppConversationEvents({ kind: "reply", id, orgId });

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

      const voiceMemos = yield* recordVoiceMemos({
        ctx: { memberId, userId, orgId },
        host: { kind: "comment", id, teamId: post.teamId },
        content,
      });

      yield* associateUploads(memberId, "Comment", id, content);
      yield* defer(
        scheduleVoiceMemos({
          ctx: { memberId, userId, orgId },
          surface: "pane",
          circleId: post.teamId,
          memos: voiceMemos,
        }),
      ).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(voiceMemos)));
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
      const tx = yield* TransactionService;
      const activity = yield* RecentActivity;

      yield* rejectAgentBlock(submittedContent);
      yield* rejectInvalidTables(submittedContent);

      const unfiledTeamId = yield* unfiledChatMessageTeam(id);

      if (Option.isSome(unfiledTeamId)) {
        return yield* editUnfiledChatMessage({
          id,
          teamId: unfiledTeamId.value,
          ctx: { memberId, ...restCtx },
          content: submittedContent,
          confirmedRemovedPollIds,
        });
      }

      const sourcePostId = yield* tx
        .run(builder.teamMessageBoardPostComment.where("id", "=", id).one())
        .pipe(Effect.andThen((candidate) => Option.fromNullable(candidate?.postId)));

      yield* lockPostMentionParticipants({
        sourcePostId,
        content: submittedContent,
        ctx: { memberId, ...restCtx },
      });

      const { comment, post: filedPost } = yield* findLockedCircleMessage({
        commentId: id,
        ctx: { memberId, ...restCtx },
      });
      const post = yield* filedPost;
      const { content } = yield* validateQuotes({
        content: submittedContent,
        ctx: { memberId, ...restCtx },
        storedContent: comment.content as JSONContent,
      });

      yield* reconcileEditedVoiceMemos({
        host: { kind: "comment", id, teamId: post.teamId },
        previous: comment.content as JSONContent,
        next: content,
      });
      yield* commentClientMutators.edit.effect({
        args: { id, content, confirmedRemovedPollIds },
        ctx: { memberId, ...restCtx },
      });
      yield* deferMessageEdited(id);

      yield* syncIntegrationBlockHost({ kind: "comment", id }, { memberId, ...restCtx });

      yield* scheduleDocumentPollEffects({
        content,
        storedContent: comment.content as JSONContent,
        postId: post.id,
        commentId: id,
        ctx: { memberId, ...restCtx },
      });

      yield* recordPostMentionEvents({
        sourcePostId: post.id,
        sourceCommentId: id,
        content,
        ctx: { memberId, ...restCtx },
      });

      yield* reassociateUploads(memberId, "Comment", id, content);

      const editedAt = yield* Clock.currentTimeMillis;
      const plainText = yield* convertToPlainText("comments", content);
      const previousContent = comment.content as JSONContent;
      const chatEntry = yield* tx.run(builder.circleStreamEntry.where("messageId", "=", id).one());

      yield* defer(scheduleCommentSync(id));
      yield* defer(schedulePostMemoryExtraction(post.id));
      yield* defer(scheduleBindPostResources(post.id));
      yield* defer(scheduleBindPostLinks({ postId: post.id, trigger: "reply" }));
      yield* Effect.if(chatEntry !== undefined && comment.repliesToId === null, {
        onTrue: () =>
          scheduleChatEditAssistance({
            ctx: { memberId, ...restCtx },
            teamId: post.teamId,
            messageId: id,
            postId: post.id,
            replyToMessageId: comment.replyToMessageId,
            content,
            previousContent,
            editedAt,
          }),
        onFalse: () =>
          boardReplySource({
            id,
            postId: post.id,
            content,
            internal: comment.internal,
            repliesToId: comment.repliesToId,
          }).pipe(
            Effect.flatMap((source) =>
              defer(
                scheduleReplyAssistance({
                  trigger: circleAgentEditTrigger({ source, previousContent }),
                  member: { memberId, orgId: restCtx.orgId, userId: restCtx.userId },
                  postId: post.id,
                  replyId: id,
                  plainText,
                  updatedAt: editedAt,
                }),
              ),
            ),
          ),
      });
      yield* defer(activity.record(memberId, { kind: "replyEdited", replyId: id }));
    }),
  ),
};
