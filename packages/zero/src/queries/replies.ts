import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  commentReactions,
  hasAccessToTeam,
  hasNarrowedAccess,
  inAccessibleTeam,
  inMyGeneralCircle,
  myCommentSub,
  visibleComment,
  withActorIdentity,
} from "#helpers/index";

const AUTHORED_BY_ME_REPLIES_DEFAULT_LIMIT = 2;

export const repliesQueries = {
  threadNotificationMute: defineQuery(
    Schema.Struct({ rootReplyId: Schema.String }),
    ({ args: { rootReplyId }, ctx }) =>
      builder.teamMessageBoardPostCommentThreadSubscriber
        .where("commentId", "=", rootReplyId)
        .whereExists(
          "comment",
          (comment) =>
            comment
              .where("id", "=", rootReplyId)
              .whereExists(
                "post",
                (post) => post.whereExists("team", hasNarrowedAccess(ctx), { flip: false }),
                { flip: false },
              ),
          { flip: false },
        )
        .whereExists("teamMember", (q) => q.where("memberId", "=", ctx.memberId))
        .one(),
  ),
  replyPresenceById: defineQuery(
    Schema.Struct({ id: Schema.String, postId: Schema.String, teamId: Schema.String }),
    ({ args: { id, postId, teamId }, ctx }) =>
      visibleComment(ctx)(builder.teamMessageBoardPostComment.where("id", "=", id))
        .whereExists("post", (q) =>
          q.where("id", "=", postId).whereExists("team", hasAccessToTeam(ctx, teamId), {
            scalar: true,
          }),
        )
        .one(),
  ),
  replyById: defineQuery(Schema.Struct({ id: Schema.String }), ({ args: { id }, ctx }) =>
    visibleComment(ctx)(builder.teamMessageBoardPostComment.where("id", "=", id))
      .whereExists("post", inAccessibleTeam(ctx))
      .related("author", withActorIdentity)
      .related("reactions", commentReactions)
      .related("subscribers", myCommentSub(ctx))
      .related("replies", (q) =>
        visibleComment(ctx)(q)
          .related("author", withActorIdentity)
          .orderBy("createdAt", "asc")
          .related("reactions", commentReactions),
      )
      .one(),
  ),
  byline: defineQuery(Schema.Struct({ id: Schema.String }), ({ args: { id }, ctx }) =>
    visibleComment(ctx)(builder.teamMessageBoardPostComment.where("id", "=", id))
      .whereExists("post", inAccessibleTeam(ctx))
      .related("author", withActorIdentity)
      .one(),
  ),
  location: defineQuery(Schema.Struct({ id: Schema.String }), ({ args: { id }, ctx }) =>
    visibleComment(ctx)(builder.teamMessageBoardPostComment.where("id", "=", id))
      .whereExists("post", inAccessibleTeam(ctx))
      .one(),
  ),
  authoredByMe: defineQuery(
    Schema.Struct({ limit: Schema.optional(Schema.Number) }),
    ({ args: { limit }, ctx }) =>
      builder.teamMessageBoardPostComment
        .where("authorId", "=", ctx.memberId)
        .whereExists("post", inAccessibleTeam(ctx), { flip: false })
        .orderBy("createdAt", "desc")
        .limit(limit ?? AUTHORED_BY_ME_REPLIES_DEFAULT_LIMIT),
  ),
  authoredInGeneralByMe: defineQuery(Schema.Struct({}), ({ ctx }) =>
    builder.teamMessageBoardPostComment
      .where("authorId", "=", ctx.memberId)
      .where("internal", "=", false)
      .whereExists("team", inMyGeneralCircle(ctx))
      .orderBy("createdAt", "desc")
      .one(),
  ),
  latestOwnInPost: defineQuery(
    Schema.Struct({ postId: Schema.String, teamId: Schema.String }),
    ({ args: { postId, teamId }, ctx }) =>
      builder.teamMessageBoardPostComment
        .where("postId", "=", postId)
        .where("authorId", "=", ctx.memberId)
        .whereExists("post", (post) =>
          post.where("id", "=", postId).whereExists("team", hasAccessToTeam(ctx, teamId), {
            scalar: true,
          }),
        )
        .whereExists("event")
        .related("event")
        .orderBy("createdAt", "desc")
        .one(),
  ),
};

export type ReplyLocationResult = QueryResultType<typeof repliesQueries.location>;
export type AuthoredByMeRepliesResult = QueryResultType<typeof repliesQueries.authoredByMe>;
