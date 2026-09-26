import type { JSONContent } from "@tiptap/core";
import { subtreeRange } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, UlidSchema } from "@reintersect/effect/schema";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { isActiveTeamMemberBySession } from "#helpers/index";
import { maxActivityId } from "#mutations/activity";
import { promoteLockedAppConversation } from "#mutations/appConversation";
import {
  adjustLockedPostCounters,
  assertCommentDeletable,
  assertCommentOwnership,
  computeEventPlacement,
  ensurePostFollow,
  ensureThreadWatermarkRow,
} from "#mutations/comment.utils";
import { findLockedAccessiblePostWithTeam, findLockedCommentPost } from "#mutations/lockedEntities";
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
      },
      ctx,
    }) {
      const tx = yield* TransactionService;

      const { post, team } = yield* findLockedAccessiblePostWithTeam({ postId, ctx });

      yield* tx.mutate.teamMessageBoardPostComment.insert({
        id,
        content,
        postId,
        createdAt,
        updatedAt: createdAt,
        authorId: ctx.memberId,
        repliesToId,
      });

      const placement = yield* computeEventPlacement({ eventId, rootPostId: postId, repliesToId });

      yield* tx.mutate.teamMessageBoardPostEvent.insert({
        id: eventId,
        kind: "reply",
        rootPostId: postId,
        parentId: placement.parentId,
        sortPath: placement.sortPath,
        replyId: id,
      });

      yield* tx.mutate.teamMessageBoardActivity.insert({
        id: eventId,
        createdAt,
        teamId: team.id,
        postId,
        replyId: id,
        actorId: ctx.memberId,
      });

      yield* promoteLockedAppConversation({
        post,
        team,
        eventId,
        createdAt,
        promotedByMemberId: ctx.memberId,
      }).pipe(Effect.when(() => post.appStreamId !== null && post.promotedAt === null));

      const feedEvent = yield* tx
        .run(builder.teamMessageBoardEvent.where("postId", "=", postId).one())
        .pipe(Effect.map(Option.fromNullable));

      yield* Option.match(feedEvent, {
        onNone: () => Effect.void,
        onSome: (event) =>
          tx.mutate.teamMessageBoardEvent.update({
            id: event.id,
            activitySortPath: maxActivityId(event.activitySortPath, eventId),
          }),
      });
      yield* tx.mutate.team.update({
        id: team.id,
        latestActivityId: maxActivityId(team.latestActivityId, eventId),
      });

      yield* adjustLockedPostCounters({
        postId,
        commentDelta: 1,
        eventDelta: placement.mintedParent ? 2 : 1,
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
    }),
    Effect.fn("comment.edit.client")(function* ({ args: { id, content }, ctx }) {
      const comment = yield* assertCommentOwnership(id, ctx);

      const tx = yield* TransactionService;
      const now = yield* Clock.currentTimeMillis;

      yield* tx.mutate.teamMessageBoardPostComment.update({
        id,
        content,
        editedAt: now,
        updatedAt: now,
      });

      const reactions = yield* tx.run(
        builder.teamMessageBoardPostCommentReaction.where("commentId", "=", id),
      );

      yield* remapReactionAnchors({
        oldContent: comment.content as JSONContent,
        newContent: content,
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
