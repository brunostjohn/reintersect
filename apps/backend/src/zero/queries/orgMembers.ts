import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { z } from "zod";
import { builder, SessionContext } from "..";

export const orgMembers = syncedQueryWithContext(
  "orgMembers",
  z.tuple([z.object({ search: z.string().optional() })]),
  ({ memberId, orgId }: SessionContext, { search }) => {
    return builder.member
      .whereExists("organization", (q) =>
        q.where("id", "=", orgId).whereExists("members", (q) =>
          q
            .where("id", "=", memberId)
            .where("deactivated", "=", false)
            .where(({ or, cmp }) => or(cmp("role", "owner"), cmp("role", "admin")))
        )
      )
      .related("user", (q) =>
        (search?.trim()?.length ?? 0) > 0
          ? q.where(({ or, cmp }) =>
              or(
                cmp("firstName", "ILIKE", `%${search}%`),
                cmp("lastName", "ILIKE", `%${search}%`),
                cmp("email", "ILIKE", `%${search}%`)
              )
            )
          : q
      )
      .where("deactivated", "=", false)
      .orderBy("createdAt", "desc");
  }
);

export type OrgMembersResult = QueryResultType<typeof orgMembers>;
