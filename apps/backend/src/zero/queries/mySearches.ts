import { defineQuery, type QueryResultType } from "@rocicorp/zero";
import { builder } from "..";
import { type } from "arktype";

export const mySearches = defineQuery(
  type({
    memberId: "string",
    limit: "number?",
  }),
  ({ args: { memberId, limit } }) => {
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
