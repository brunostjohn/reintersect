import { defineQuery, type QueryResultType } from "@reintersect/database/zero";
import { type } from "arktype";
import { builder } from "@/zero";
import { activeMemberWithName } from "./helpers";

export const mySearches = defineQuery(
  type({
    memberId: "string",
    limit: "number?",
  }),
  ({ args: { memberId, limit } }) => {
    if (!limit)
      return builder.searchQuery
        .where("memberId", "=", memberId)
        .whereExists("member", activeMemberWithName)
        .related("selectedPost", (q) =>
          q.related("team").related("author", (q) => q.related("user")),
        )
        .related("selectedCircle")
        .related("selectedMember", (q) => q.related("user"))
        .orderBy("createdAt", "desc");

    return builder.searchQuery
      .where("memberId", "=", memberId)
      .whereExists("member", activeMemberWithName)
      .related("selectedPost", (q) => q.related("team").related("author", (q) => q.related("user")))
      .related("selectedCircle")
      .related("selectedMember", (q) => q.related("user"))
      .orderBy("createdAt", "desc")
      .limit(limit);
  },
);

export type Search = QueryResultType<typeof mySearches>;
