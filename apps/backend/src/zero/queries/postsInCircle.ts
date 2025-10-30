import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { z } from "zod";
import { builder, SessionContext } from "..";

export const postsInCircle = syncedQueryWithContext(
  "postsInCircle",
  z.tuple([z.string()]),
  ({ memberId }: SessionContext, circleSlug) => {
    return builder.teamMessageBoardPost
      .whereExists("team", (q) =>
        q
          .whereExists("teamMembers", (q) =>
            q.where("memberId", "=", memberId).where("disabled", "=", false)
          )
          .where("slug", "=", circleSlug)
      )
      .orderBy("createdAt", "desc")
      .related("comments", (q) => q.related("author", (q) => q.related("user")))
      .related("reactions", (q) =>
        q.related("createdByTeamMember", (q) => q.related("member", (q) => q.related("user")))
      )
      .related("author", (q) => q.related("user").one())
      .related("subscribers", (q) =>
        q.whereExists("teamMember", (q) => q.where("memberId", "=", memberId))
      );
  }
);

export type PostsInCircleResult = QueryResultType<typeof postsInCircle>;
