import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  commentReactions,
  hasAccess,
  myCommentSub,
  paginate,
  WithPagination,
} from "#helpers/index";

export const eventQueries = {
  conversationEvents: defineQuery(
    Schema.Struct({ postId: Schema.String }).pipe(WithPagination()),
    ({ args: { limit, start, dir, postId }, ctx }) =>
      paginate(
        builder.teamMessageBoardPostEvent
          .where("rootPostId", "=", postId)
          .whereExists(
            "rootPost",
            (q) => q.where("id", "=", postId).whereExists("team", hasAccess(ctx)),
            { scalar: true },
          )
          .related("reply", (q) =>
            q
              .related("author", (q) => q.related("user"))
              .related("reactions", commentReactions)
              .related("subscribers", myCommentSub(ctx)),
          ),
        { limit, dir, start, orderBy: "sortPath" },
      ),
  ),
  conversationEventById: defineQuery(
    Schema.Struct({ id: Schema.String }),
    ({ args: { id }, ctx }) =>
      builder.teamMessageBoardPostEvent
        .where("id", "=", id)
        .whereExists("rootPost", (q) => q.whereExists("team", hasAccess(ctx)))
        .related("reply", (q) =>
          q
            .related("author", (q) => q.related("user"))
            .related("reactions", commentReactions)
            .related("subscribers", myCommentSub(ctx)),
        )
        .one(),
  ),
};
