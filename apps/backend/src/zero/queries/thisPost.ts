import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { z } from "zod";
import { builder, SessionContext } from "..";

export const thisPost = syncedQueryWithContext(
  "thisPost",
  z.tuple([z.string()]),
  ({ memberId }: SessionContext, postId) => {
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
          .orderBy("createdAt", "asc")
      )
      .related("reactions", (q) =>
        q.related("createdByTeamMember", (q) => q.related("member", (q) => q.related("user")))
      )
      .related("author", (q) => q.related("user").one())
      .related("subscribers", (q) =>
        q.whereExists("teamMember", (q) => q.where("memberId", "=", memberId))
      )
      .related("team")
      .one();
  }
);

export type ThisPostResult = QueryResultType<typeof thisPost>;
