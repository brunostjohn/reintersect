import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { builder, SessionContext } from "..";
import { zeroType as type } from "./typeHelper";

export const orgMembers = syncedQueryWithContext(
  "orgMembers",
  type([
    {
      memberId: "string",
      orgId: "string",
      search: "string?",
    },
  ]),
  (_: SessionContext, { memberId, orgId, search }) => {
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
