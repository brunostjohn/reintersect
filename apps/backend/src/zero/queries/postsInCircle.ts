import { syncedQueryWithContext } from "@rocicorp/zero";
import { z } from "zod";
import { builder, SessionContext } from "..";

export const postsInCircle = syncedQueryWithContext(
  "postsInCircle",
  z.tuple([z.string()]),
  ({ memberId }: SessionContext, circleSlug) => {
    return builder.teamMessageBoardPost
      .whereExists("team", (q) =>
        q
          .whereExists("members", (q) =>
            q.where("memberId", "=", memberId).where("disabled", "=", false)
          )
          .where("slug", "=", circleSlug)
      )
      .orderBy("createdAt", "desc")
      .related("comments", (q) => q.related("author", (q) => q.related("user")))
      .related("TeamMessageBoardPostReaction", (q) =>
        q.related("createdByMember", (q) => q.related("user"))
      )
      .related("author", (q) => q.related("user").one())
      .related("subscribers", (q) => q.where("memberId", "=", memberId));
  }
);

export type PostsInCircleResult = NonNullable<
  Awaited<ReturnType<ReturnType<typeof postsInCircle>["run"]>>
>;
