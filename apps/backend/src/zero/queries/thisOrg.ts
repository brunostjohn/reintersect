import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { z } from "zod";
import { builder, SessionContext } from "..";

export const thisOrg = syncedQueryWithContext(
  "thisOrg",
  z.tuple([]),
  ({ memberId, orgId }: SessionContext) => {
    return builder.organization
      .where("id", "=", orgId)
      .whereExists("members", (q) =>
        q
          .where("id", "=", memberId)
          .where("deactivated", "=", false)
          .where(({ or, cmp }) => or(cmp("role", "owner"), cmp("role", "admin")))
      )
      .one();
  }
);

export type ThisOrgResult = QueryResultType<typeof thisOrg>;
