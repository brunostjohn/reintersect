import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { builder, SessionContext } from "..";
import { zeroType as type } from "./typeHelper";

export const circleMembers = syncedQueryWithContext(
  "circleMembers",
  type([
    {
      memberId: "string",
      circleSlug: "string",
      searchValue: "string?",
    },
  ]),
  (_: SessionContext, { memberId, circleSlug, searchValue }) => {
    return builder.teamMember
      .whereExists("team", (q) =>
        q.where("slug", "=", circleSlug).whereExists("teamMembers", (q) =>
          q
            .where("memberId", "=", memberId)
            .where("disabled", "=", false)
            .where(({ or, cmp }) => or(cmp("role", "Owner"), cmp("role", "Admin")))
        )
      )
      .where("disabled", "=", false)
      .related("member", (q) =>
        (searchValue?.trim()?.length ?? 0) > 0
          ? q.related("user", (q) =>
              q
                .where(({ or, cmp }) =>
                  or(
                    cmp("firstName", "ILIKE", `%${searchValue}%`),
                    cmp("lastName", "ILIKE", `%${searchValue}%`),
                    cmp("email", "ILIKE", `%${searchValue}%`)
                  )
                )
                .where("firstName", "!=", "null")
                .where("lastName", "!=", "null")
            )
          : q.related("user")
      )
      .orderBy("createdAt", "desc");
  }
);

export type CircleMembersResult = QueryResultType<typeof circleMembers>;
