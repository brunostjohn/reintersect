import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { z } from "zod";
import { builder, SessionContext } from "..";

export const mySearches = syncedQueryWithContext(
  "mySearches",
  z.tuple([
    z.object({
      limit: z.number().optional(),
    }),
  ]),
  ({ memberId }: SessionContext, { limit }) => {
    if (!limit)
      return builder.searchQuery
        .where("memberId", "=", memberId)
        .whereExists("member", (q) =>
          q
            .where("deactivated", "=", false)
            .whereExists("user", (q) =>
              q.where("firstName", "!=", "null").where("lastName", "!=", "null")
            )
        )
        .related("selectedPost", (q) =>
          q.related("team").related("author", (q) => q.related("user"))
        )
        .related("selectedCircle")
        .related("selectedMember", (q) => q.related("user"))
        .orderBy("createdAt", "desc");

    return builder.searchQuery
      .where("memberId", "=", memberId)
      .whereExists("member", (q) =>
        q
          .where("deactivated", "=", false)
          .whereExists("user", (q) =>
            q.where("firstName", "!=", "null").where("lastName", "!=", "null")
          )
      )
      .related("selectedPost", (q) => q.related("team").related("author", (q) => q.related("user")))
      .related("selectedCircle")
      .related("selectedMember", (q) => q.related("user"))
      .orderBy("createdAt", "desc")
      .limit(limit);
  }
);

export type Search = QueryResultType<typeof mySearches>;
