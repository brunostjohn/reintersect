import { syncedQueryWithContext } from "@rocicorp/zero";
import { z } from "zod";
import { builder, SessionContext, SyncedQueryOutput } from "..";

export const thisPost = syncedQueryWithContext(
  "thisPost",
  z.tuple([z.string()]),
  ({ memberId }: SessionContext, postId) => {
    return builder.teamMessageBoardPost
      .whereExists("team", (q) =>
        q.whereExists("members", (q) =>
          q.where("memberId", "=", memberId).where("disabled", "=", false)
        )
      )
      .where("id", "=", postId)
      .related("comments", (q) =>
        q
          .related("author", (q) => q.related("user"))
          .related("TeamMessageBoardPostCommentReaction", (q) =>
            q.related("createdByMember", (q) => q.related("member", (q) => q.related("user")))
          )
          .orderBy("createdAt", "asc")
      )
      .related("TeamMessageBoardPostReaction", (q) =>
        q.related("createdByMember", (q) => q.related("user"))
      )
      .related("author", (q) => q.related("user").one())
      .related("subscribers", (q) => q.where("memberId", "=", memberId))
      .related("team")
      .one();
  }
);

export type ThisPostResult = SyncedQueryOutput<typeof thisPost>;
