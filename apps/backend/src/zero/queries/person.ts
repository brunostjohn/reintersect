import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { builder, SessionContext } from "..";
import { zeroType as type } from "./typeHelper";

export const person = syncedQueryWithContext(
  "person",
  type([
    {
      orgId: "string",
      memberId: "string",
    },
  ]),
  (_: SessionContext, { orgId, memberId }) => {
    return builder.member
      .one()
      .where("organizationId", "=", orgId)
      .where("deactivated", "=", false)
      .where("id", "=", memberId)
      .whereExists("user", (q) =>
        q.where("firstName", "!=", "null").where("lastName", "!=", "null")
      )
      .related("user");
  }
);

export type PersonResult = QueryResultType<typeof person>;
