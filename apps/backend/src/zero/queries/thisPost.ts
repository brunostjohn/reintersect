import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { builder, SessionContext } from "..";
import { zeroType as type } from "./typeHelper";

export const thisPost = syncedQueryWithContext(
  "thisPost",
  type([
    {
      memberId: "string",
      postId: "string",
    },
  ]),
  (_: SessionContext, { memberId, postId }) => {
    return builder.teamMessageBoardPost
      .whereExists("team", (q) =>
        q.whereExists("teamMembers", (q) =>
          q.where("memberId", "=", memberId).where("disabled", "=", false)
        )
      )
      .where("id", "=", postId)
      .related("comments", (q) =>
        q
          .related("author", (q) => q.related("user"))
          .related("reactions", (q) =>
            q.related("createdByTeamMember", (q) => q.related("member", (q) => q.related("user")))
          )
          .related("replies", (q) =>
            q
              .related("author", (q) => q.related("user"))
              .related("subscribers", (q) =>
                q.whereExists("teamMember", (q) => q.where("memberId", "=", memberId)).one()
              )
              .orderBy("createdAt", "asc")
              .related("reactions", (q) =>
                q.related("createdByTeamMember", (q) =>
                  q.related("member", (q) => q.related("user"))
                )
              )
          )
          .orderBy("createdAt", "asc")
      )
      .related("reactions", (q) =>
        q.related("createdByTeamMember", (q) => q.related("member", (q) => q.related("user")))
      )
      .related("author", (q) => q.related("user").one())
      .related("subscribers", (q) =>
        q
          .whereExists("teamMember", (q) => q.where("memberId", "=", memberId))
          .one()
          .related("teamMember", (q) => q.where("memberId", "=", memberId).one())
      )
      .related("team")
      .one();
  }
);

export type ThisPostResult = QueryResultType<typeof thisPost>;
