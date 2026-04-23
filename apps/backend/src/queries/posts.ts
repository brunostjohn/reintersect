import type { QueryResultType } from "@reintersect/database/zero";
import { Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineQuery } from "@/zero/effect/query";
import { hasAccess, myPostSub, postReactions, topCommenters } from "@/zero/helpers";

export const postQueries = {
  thisPost: defineQuery(
    Schema.Struct({
      postId: Schema.String,
    }),
    ({ args: { postId }, ctx }) =>
      builder.teamMessageBoardPost
        .whereExists("team", hasAccess(ctx), { scalar: true })
        .where("id", "=", postId)
        .related("reactions", postReactions)
        .related("author", (q) => q.related("user").one())
        .related("subscribers", myPostSub(ctx))
        .related("topCommenters", topCommenters)
        .related("team")
        .one(),
  ),
  isSubscribed: defineQuery(
    Schema.Struct({
      postId: Schema.String,
    }),
    ({ args: { postId }, ctx }) =>
      builder.teamMessageBoardPostSubscriber
        .where("postId", "=", postId)
        .whereExists("teamMember", (q) => q.where("memberId", "=", ctx.memberId), { scalar: true })
        .related("teamMember", (q) => q.where("memberId", "=", ctx.memberId).one())
        .one(),
  ),
  isSubscribedToComment: defineQuery(
    Schema.Struct({
      commentId: Schema.String,
    }),
    ({ args: { commentId }, ctx }) =>
      builder.teamMessageBoardPostCommentThreadSubscriber
        .where("commentId", "=", commentId)
        .whereExists("teamMember", (q) => q.where("memberId", "=", ctx.memberId), { scalar: true })
        .related("teamMember", (q) => q.where("memberId", "=", ctx.memberId).one())
        .one(),
  ),
};

export type ThisPostResult = QueryResultType<typeof postQueries.thisPost>;
export type IsSubscribedResult = QueryResultType<typeof postQueries.isSubscribed>;
export type IsSubscribedToCommentResult = QueryResultType<typeof postQueries.isSubscribedToComment>;
