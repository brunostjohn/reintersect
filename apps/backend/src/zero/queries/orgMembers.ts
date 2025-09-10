import { syncedQueryWithContext } from "@rocicorp/zero";
import { z } from "zod";
import { builder, SessionContext } from "..";

export const orgMembers = syncedQueryWithContext(
  "orgMembers",
  z.tuple([]),
  ({ memberId, orgId }: SessionContext) => {
    return builder.member
      .whereExists("organization", (q) =>
        q.where("id", "=", orgId).whereExists("members", (q) =>
          q
            .where("id", "=", memberId)
            .where("deactivated", "=", false)
            .where(({ or, cmp }) => or(cmp("role", "owner"), cmp("role", "admin")))
        )
      )
      .related("user");
  }
);

export type OrgMembersResult = NonNullable<
  Awaited<ReturnType<ReturnType<typeof orgMembers>["run"]>>
>;
