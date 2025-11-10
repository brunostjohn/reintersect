import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { builder, SessionContext } from "..";
import { zeroType as type } from "./typeHelper";

export const thisOrg = syncedQueryWithContext(
  "thisOrg",
  type([
    {
      memberId: "string",
      orgId: "string",
    },
  ]),
  (_: SessionContext, { memberId, orgId }) => {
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
