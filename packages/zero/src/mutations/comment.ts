import type { JSONContent } from "@tiptap/core";
import { subtreeRange } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Cuid2Schema, UlidSchema } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { defineEffectMutator } from "#effect/client";
import { isActiveTeamMemberBySession } from "#helpers/index";
import { promoteLockedAppConversation } from "#mutations/appConversation";
import { logTombstones } from "#mutations/circleChat/serverHooks";
import { removeStreamEntries } from "#mutations/circleChat/surface";
import { joinCircle } from "#mutations/circleMembership";
import {
  adjustLockedPostCounters,
  advanceReplyActivity,
  assertCommentDeletable,
  assertCommentOwnership,
  ensurePostFollow,
  ensureThreadWatermarkRow,
  insertReplyEventRows,
} from "#mutations/comment.utils";
import { deletePollRecords, rejectUnfiledPolls, syncDocumentPolls } from "#mutations/documentPolls";
import {
  assertCircleWritable,
  findLockedAccessiblePostWithTeam,
  findLockedCircleMessage,
} from "#mutations/lockedEntities";
import { validateMemberDocument } from "#mutations/memberDocument";
import { remapReactionAnchors } from "#mutations/reactionAnchors";

interface RemoveFiledReplyRowsOptions {
  readonly id: string;
  readonly post: { readonly id: string; readonly appEventCount: number };
}

const removeFiledReplyRows = Effect.fn("comment.removeFiledReplyRows.client")(function* ({
  id,
  post,
}: RemoveFiledReplyRowsOptions) {
  const tx = yield* TransactionService;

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
          .where("rootPostId", "=", post.id)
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

  yield* adjustLockedPostCounters({
    postId: post.id,
    commentDelta: -Math.max(1, removedEventCount),
    eventDelta: -removedEventCount,
  });
  yield* tx.mutate.teamMessageBoardPost
    .update({
      id: post.id,
      appEventCount: Math.max(0, post.appEventCount - removedAppReplies.length),
    })
    .pipe(Effect.when(() => removedAppReplies.length > 0));
});

interface SubtreeWalk {
  readonly frontier: ReadonlyArray<string>;
  readonly found: ReadonlyArray<string>;
}

export const commentSubtreeReplyIds = Effect.fn("comment.subtreeReplyIds.client")(function* (
  id: string,
) {
  const tx = yield* TransactionService;

  const start: SubtreeWalk = { frontier: [id], found: [] };
  const { found } = yield* Effect.iterate(start, {
    while: ({ frontier }) => Array.isNonEmptyReadonlyArray(frontier),
    body: ({ frontier, found: earlier }) =>
      tx.run(builder.teamMessageBoardPostComment.where("repliesToId", "IN", [...frontier])).pipe(
        Effect.map((replies): SubtreeWalk => {
          const replyIds = Array.map(replies, (reply) => reply.id);

          return { frontier: replyIds, found: [...earlier, ...replyIds] };
        }),
      ),
  });

  return found;
});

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
      yield* validateMemberDocument({ type: "comments", document: content });
      yield* joinCircle({ teamId: team.id, ctx, source: "message" });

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
        streamEntry: "whenSurfaceActive",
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

      const { comment, teamId, post } = yield* findLockedCircleMessage({ commentId: id, ctx }).pipe(
        Effect.onError(() => Effect.annotateCurrentSpan({ commentFound: false })),
      );

      yield* assertCommentDeletable({ comment, post: { teamId }, ctx });
      yield* assertCircleWritable(teamId);

      yield* Effect.annotateCurrentSpan({
        commentFound: true,
        commentId: id,
        postId: comment.postId,
      });

      const subtreeIds = [id, ...(yield* commentSubtreeReplyIds(id))];
      const polls = yield* tx.run(builder.poll.where("commentId", "IN", subtreeIds));
      const streamEntries = yield* tx.run(
        builder.circleStreamEntry.where("messageId", "IN", subtreeIds),
      );

      yield* Effect.transposeMapOption(post, (filedPost) =>
        removeFiledReplyRows({ id, post: filedPost }),
      );
      yield* Effect.forEach(polls, (poll) => deletePollRecords(poll.id), { discard: true });
      yield* removeStreamEntries({ teamId, entries: streamEntries });

      yield* tx.mutate.teamMessageBoardPostComment.delete({
        id,
      });
      yield* logTombstones({
        teamId,
        kind: "message",
        entityIds: Array.filterMap(streamEntries, ({ messageId }) =>
          Option.fromNullable(messageId),
        ),
      });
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

      const { comment, teamId } = yield* findLockedCircleMessage({ commentId: id, ctx });

      yield* assertCommentOwnership({ comment, ctx });
      yield* assertCircleWritable(teamId);
      yield* validateMemberDocument({ type: "comments", document: content });

      const publishedContent = yield* Option.match(Option.fromNullable(comment.postId), {
        onNone: () => rejectUnfiledPolls(content),
        onSome: (postId) =>
          syncDocumentPolls({
            content,
            postId,
            commentId: id,
            memberId: ctx.memberId,
            confirmedRemovedPollIds,
          }),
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
