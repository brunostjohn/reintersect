import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { z } from "zod";
import { builder, SessionContext } from "..";

export const searchMembersNotInCircle = syncedQueryWithContext(
  "searchMembersNotInCircle",
  z.tuple([z.object({ circleSlug: z.string(), searchValue: z.string().optional() })]),
  ({ memberId }: SessionContext, { circleSlug, searchValue }) => {
    return builder.member
      .where("id", "!=", memberId)
      .where("deactivated", "=", false)
      .whereExists("user", (q) =>
        (searchValue?.trim()?.length ?? 0) > 0
          ? q.where(({ or, cmp }) =>
              or(
                cmp("firstName", "ILIKE", `%${searchValue}%`),
                cmp("lastName", "ILIKE", `%${searchValue}%`),
                cmp("email", "ILIKE", `%${searchValue}%`)
              )
            )
          : q.where("firstName", "!=", "null").where("lastName", "!=", "null")
      )
      .where(({ not, exists }) =>
        not(
          exists("teamMember", (q) =>
            q
              .whereExists("team", (q) => q.where("slug", "=", circleSlug))
              .where("disabled", "=", false)
          )
        )
      )
      .related("user")
      .orderBy("createdAt", "desc");
  }
);

export type SearchMembersNotInCircleResult = QueryResultType<typeof searchMembersNotInCircle>;
