import { Schema } from "effect";
import { builder } from "#builder";
import { defineQuery } from "#effect/query";
import {
  commentReactions,
  hasAccess,
  hasAccessToTeam,
  inAccessiblePost,
  myCommentSub,
} from "#helpers/index";

export const repliesQueries = {
  threadNotificationMute: defineQuery(
    Schema.Struct({ rootReplyId: Schema.String }),
    ({ args: { rootReplyId }, ctx }) =>
      builder.teamMessageBoardPostCommentThreadSubscriber
        .where("commentId", "=", rootReplyId)
        .whereExists("comment", inAccessiblePost(ctx))
        .whereExists("teamMember", (q) => q.where("memberId", "=", ctx.memberId))
        .one(),
  ),
  replyPresenceById: defineQuery(
    Schema.Struct({ id: Schema.String, postId: Schema.String, teamId: Schema.String }),
    ({ args: { id, postId, teamId }, ctx }) =>
      builder.teamMessageBoardPostComment
        .where("id", "=", id)
        .whereExists(
          "post",
          (q) =>
            q.where("id", "=", postId).whereExists("team", hasAccessToTeam(ctx, teamId), {
              scalar: true,
            }),
          { scalar: true },
        )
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
