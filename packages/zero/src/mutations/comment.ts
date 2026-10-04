import type { JSONContent } from "@tiptap/core";
import { subtreeRange } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, UlidSchema } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { isActiveTeamMemberBySession } from "#helpers/index";
import { promoteLockedAppConversation } from "#mutations/appConversation";
import {
  adjustLockedPostCounters,
  advanceReplyActivity,
  assertCommentDeletable,
  assertCommentOwnership,
  ensurePostFollow,
  ensureThreadWatermarkRow,
  insertReplyEventRows,
} from "#mutations/comment.utils";
import { deletePollRecords, syncDocumentPolls } from "#mutations/documentPolls";
import {
  assertCircleWritable,
  findLockedAccessiblePostWithTeam,
  findLockedCommentPost,
} from "#mutations/lockedEntities";
import { remapReactionAnchors } from "#mutations/reactionAnchors";

export const commentCoreClientMutators = {
  create: defineEffectMutator(
    Schema.Struct({
      content: Schema.Any,
      postId: Schema.String,
      id: Schema.String,
      repliesToId: Schema.optional(Schema.String),
      createdAt: Schema.Int,
      eventId: UlidSchema,
      threadSubscriberId: Cuid2Schema,
      postSubscriberId: Cuid2Schema,
      internal: Schema.optional(Schema.Boolean),
      internalDefault: Schema.optional(Schema.Boolean),
    }),
    Effect.fn("comment.create.client")(function* ({
      args: {
        postId,
        content,
        id,
        repliesToId,
        createdAt,
        eventId,
        threadSubscriberId,
        postSubscriberId,
        internal,
      },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const { post, team } = yield* findLockedAccessiblePostWithTeam({ postId, ctx });

      yield* assertCircleWritable(team.id);

      const repliesToInternal = yield* Option.match(Option.fromNullable(repliesToId), {
        onNone: () => Effect.succeed(false),
        onSome: (parentId) =>
          tx
            .run(
              builder.teamMessageBoardPostComment
                .where("id", "=", parentId)
                .where("postId", "=", postId)
                .where("internal", "=", true)
                .one(),
            )
            .pipe(Effect.map((parent) => parent !== undefined)),
      });

      const placement = yield* insertReplyEventRows({
        id,
        postId,
        teamId: team.id,
        content,
        repliesToId,
        createdAt,
        eventId,
        authorId: ctx.memberId,
        triggeredByMemberId: null,
        internal: internal === true || repliesToInternal,
      });

      const publishedContent = yield* syncDocumentPolls({
        content,
        postId,
        commentId: id,
        memberId: ctx.memberId,
      });
      if (publishedContent !== content)
        yield* tx.mutate.teamMessageBoardPostComment.update({ id, content: publishedContent });

      yield* promoteLockedAppConversation({
        post,
        team,
        eventId,
        createdAt,
        promotedByMemberId: ctx.memberId,
      }).pipe(Effect.when(() => post.appStreamId !== null && post.promotedAt === null));

      yield* advanceReplyActivity({
        postId,
        team,
        eventId,
        mintedParent: placement.mintedParent,
      });

      const teamMember = yield* tx
        .run(
          isActiveTeamMemberBySession(ctx)(builder.teamMember)
            .where("teamId", "=", post.teamId)
            .one(),
        )
        .pipe(Effect.andThen(Option.fromNullable));

      if (repliesToId) {
        yield* Effect.annotateCurrentSpan({ isReply: true });
      }

      yield* ensurePostFollow({
        postId,
        teamMemberId: teamMember.id,
        subscriberId: postSubscriberId,
      });
      yield* ensureThreadWatermarkRow({
        rootReplyId: repliesToId ?? id,
        teamMemberId: teamMember.id,
        subscriberId: threadSubscriberId,
      });
    }),
  ),

  delete: defineEffectMutator(
    Schema.Struct({
      id: Schema.String,
    }),
    Effect.fn("comment.delete.client")(function* ({ args: { id }, ctx }) {
      const tx = yield* TransactionService;

      yield* Effect.annotateCurrentSpan({
        commentId: id,
        memberId: ctx.memberId,
        userId: ctx.userId,
        orgId: ctx.orgId,
      });

      const { comment, post } = yield* findLockedCommentPost({ commentId: id, ctx }).pipe(
        Effect.onError(() => Effect.annotateCurrentSpan({ commentFound: false })),
      );

      yield* assertCommentDeletable({ comment, post, ctx });
      yield* assertCircleWritable(post.teamId);

      yield* Effect.annotateCurrentSpan({
        commentFound: true,
        commentId: id,
        postId: comment.postId,
      });

      const removedAppReplies = yield* tx.run(
        builder.teamMessageBoardPostComment
          .where(({ or, cmp }) => or(cmp("id", "=", id), cmp("repliesToId", "=", id)))
          .whereExists("author", (author) => author.where("kind", "=", "app")),
      );

      const eventMaybe = yield* tx
        .run(builder.teamMessageBoardPostEvent.where("replyId", "=", id).one())
        .pipe(Effect.map(Option.fromNullable));

      const removedEventCount = yield* Option.match(eventMaybe, {
        onNone: () => Effect.succeed(0),
        onSome: Effect.fn("comment.delete.events.client")(function* (event) {
          const range = subtreeRange(event.sortPath);
          const children = yield* tx.run(
            builder.teamMessageBoardPostEvent
              .where("rootPostId", "=", comment.postId)
              .where("sortPath", ">=", range.min)
              .where("sortPath", "<=", range.max),
          );

          for (const child of children) {
            yield* tx.mutate.teamMessageBoardPostEvent.delete({ id: child.id });
          }
          yield* tx.mutate.teamMessageBoardPostEvent.delete({ id: event.id });

          return children.length + 1;
        }),
      });

      const descendants = yield* tx.run(
        builder.teamMessageBoardPostComment.where("repliesToId", "=", id),
      );
      const polls = yield* tx.run(
        builder.poll.where("commentId", "IN", [id, ...descendants.map((reply) => reply.id)]),
      );
      yield* Effect.forEach(polls, (poll) => deletePollRecords(poll.id), { discard: true });

      yield* tx.mutate.teamMessageBoardPostComment.delete({
        id,
      });

      yield* adjustLockedPostCounters({
        postId: comment.postId,
        commentDelta: -Math.max(1, removedEventCount),
        eventDelta: -removedEventCount,
      });
      yield* tx.mutate.teamMessageBoardPost
        .update({
          id: post.id,
          appEventCount: Math.max(0, post.appEventCount - removedAppReplies.length),
        })
        .pipe(Effect.when(() => removedAppReplies.length > 0));
    }),
  ),

  edit: defineEffectMutator(
    Schema.Struct({
      id: Cuid2Schema,
      content: Schema.Any,
      confirmedRemovedPollIds: Schema.optional(Schema.Array(Schema.String)),
    }),
    Effect.fn("comment.edit.client")(function* ({
      args: { id, content, confirmedRemovedPollIds },
      ctx,
    }) {
      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      const { post } = yield* findLockedCommentPost({ commentId: id, ctx });
      const comment = yield* assertCommentOwnership(id, ctx);

      yield* assertCircleWritable(post.teamId);

      const publishedContent = yield* syncDocumentPolls({
        content,
        postId: comment.postId,
        commentId: id,
        memberId: ctx.memberId,
        confirmedRemovedPollIds,
      });

      yield* tx.mutate.teamMessageBoardPostComment.update({
        id,
        content: publishedContent,
        editedAt: now,
        updatedAt: now,
      });

      const reactions = yield* tx.run(
        builder.teamMessageBoardPostCommentReaction.where("commentId", "=", id),
      );

      yield* remapReactionAnchors({
        oldContent: comment.content as JSONContent,
        newContent: publishedContent,
        reactions,
        update: ({ id: reactionId, anchor }) =>
          tx.mutate.teamMessageBoardPostCommentReaction.update({
            id: reactionId,
            anchor,
            updatedAt: now,
          }),
      });
    }),
  ),
};
