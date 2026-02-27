import { defineQuery, type QueryResultType } from "@reintersect/database/zero";
import { type } from "arktype";
import { builder } from "@/zero";

export const postQueries = {
  thisPost: defineQuery(
    type({
      memberId: "string",
      postId: "string",
    }),
    ({ args: { memberId, postId } }) =>
      builder.teamMessageBoardPost
        .whereExists("team", (q) =>
          q.whereExists("teamMembers", (q) =>
            q.where("memberId", "=", memberId).where("disabled", "=", false),
          ),
        )
        .where("id", "=", postId)
        .related("comments", (q) =>
          q
            .related("author", (q) => q.related("user"))
            .related("reactions", (q) =>
              q.related("createdByTeamMember", (q) =>
                q.related("member", (q) => q.related("user")),
              ),
            )
            .related("subscribers", (q) =>
              q
                .whereExists("teamMember", (q) => q.where("memberId", "=", memberId))
                .one()
                .related("teamMember", (q) => q.where("memberId", "=", memberId).one()),
            )
            .related("replies", (q) =>
              q
                .related("author", (q) => q.related("user"))
                .orderBy("createdAt", "asc")
                .related("reactions", (q) =>
                  q.related("createdByTeamMember", (q) =>
                    q.related("member", (q) => q.related("user")),
                  ),
                ),
            )
            .orderBy("createdAt", "asc"),
        )
        .related("reactions", (q) =>
          q.related("createdByTeamMember", (q) => q.related("member", (q) => q.related("user"))),
        )
        .related("author", (q) => q.related("user").one())
        .related("subscribers", (q) =>
          q
            .whereExists("teamMember", (q) => q.where("memberId", "=", memberId))
            .one()
            .related("teamMember", (q) => q.where("memberId", "=", memberId).one()),
        )
        .related("team")
        .one(),
  ),
  isSubscribed: defineQuery(
    type({
      postId: "string",
    }),
    ({ args: { postId }, ctx: { memberId } }) =>
      builder.teamMessageBoardPostSubscriber
        .where("postId", "=", postId)
        .whereExists("teamMember", (q) => q.where("memberId", "=", memberId))
        .related("teamMember", (q) => q.where("memberId", "=", memberId).one())
        .one(),
  ),
  isSubscribedToComment: defineQuery(
    type({
      commentId: "string",
    }),
    ({ args: { commentId }, ctx: { memberId } }) =>
      builder.teamMessageBoardPostCommentThreadSubscriber
        .where("commentId", "=", commentId)
        .whereExists("teamMember", (q) => q.where("memberId", "=", memberId))
        .related("teamMember", (q) => q.where("memberId", "=", memberId).one())
        .one(),
  ),
};

export type ThisPostResult = QueryResultType<typeof postQueries.thisPost>;
export type IsSubscribedResult = QueryResultType<typeof postQueries.isSubscribed>;
export type IsSubscribedToCommentResult = QueryResultType<typeof postQueries.isSubscribedToComment>;
