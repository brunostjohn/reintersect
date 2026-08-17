import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import { commentReactions, hasAccess, myCommentSub } from "#helpers/index";

export const repliesQueries = {
  replyPresenceById: defineQuery(Schema.Struct({ id: Schema.String }), ({ args: { id }, ctx }) =>
    builder.teamMessageBoardPostComment
      .where("id", "=", id)
      .whereExists("post", (q) => q.whereExists("team", hasAccess(ctx)))
      .one(),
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
