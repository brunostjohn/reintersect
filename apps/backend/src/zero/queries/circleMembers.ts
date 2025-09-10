import { syncedQueryWithContext } from "@rocicorp/zero";
import { z } from "zod";
import { builder, SessionContext } from "..";

export const circleMembers = syncedQueryWithContext(
  "circleMembers",
  z.tuple([
    z.object({
      circleSlug: z.string(),
      searchValue: z.string().optional(),
    }),
  ]),
  ({ memberId }: SessionContext, { circleSlug, searchValue }) => {
    return builder.teamMember
      .whereExists("team", (q) =>
        q.where("slug", "=", circleSlug).whereExists("members", (q) =>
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

export type CircleMembersResult = NonNullable<
  Awaited<ReturnType<ReturnType<typeof circleMembers>["run"]>>
>;
