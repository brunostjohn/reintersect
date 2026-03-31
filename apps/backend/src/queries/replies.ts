import { Schema } from "effect";
import { builder } from "@/zero/builder";
import { defineQuery } from "@/zero/effect/query";
import {
  commentReactions,
  hasAccess,
  myCommentSub,
  paginate,
  WithPagination,
} from "@/zero/helpers";

export const repliesQueries = {
  replies: defineQuery(
    Schema.Struct({ postId: Schema.String }).pipe(WithPagination()),
    ({ args: { limit, start, dir, postId }, ctx }) =>
      paginate(
        builder.teamMessageBoardPostComment
          .where("postId", "=", postId)
          .where("repliesToId", "IS", null)
          .whereExists(
            "post",
            (q) => q.where("id", "=", postId).whereExists("team", hasAccess(ctx), { scalar: true }),
            { scalar: true },
          )
          .related("author", (q) => q.related("user"))
          .related("reactions", commentReactions)
          .related("subscribers", myCommentSub(ctx))
          .related("replies", (q) =>
            q
              .related("author", (q) => q.related("user"))
              .orderBy("createdAt", "asc")
              .related("reactions", commentReactions),
          ),
        { limit, dir, start },
      ),
  ),
  replyById: defineQuery(Schema.Struct({ id: Schema.String }), ({ args: { id }, ctx }) =>
    builder.teamMessageBoardPostComment
      .where("id", "=", id)
      .whereExists("post", (q) => q.whereExists("team", hasAccess(ctx), { scalar: true }), {
        scalar: true,
      })
      .related("author", (q) => q.related("user"))
      .related("reactions", commentReactions)
      .related("subscribers", myCommentSub(ctx))
      .related("replies", (q) =>
        q
          .related("author", (q) => q.related("user"))
          .orderBy("createdAt", "asc")
          .related("reactions", commentReactions),
      )
      .one(),
  ),
};
