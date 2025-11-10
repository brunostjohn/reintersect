import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { builder, SessionContext } from "..";
import { zeroType as type } from "./typeHelper";

export const currentOrg = syncedQueryWithContext(
  "currentOrg",
  type([
    {
      memberId: "string",
    },
  ]),
  (_: SessionContext, { memberId }) => {
    return builder.organization
      .whereExists("members", (q) =>
        q
          .where("id", "=", memberId)
          .where("deactivated", "=", false)
          .whereExists("user", (q) =>
            q.where("firstName", "!=", "null").where("lastName", "!=", "null")
          )
      )
      .one();
  }
);

export type CurrentOrgResult = QueryResultType<typeof currentOrg>;
