import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { builder, SessionContext } from "..";
import { zeroType as type } from "./typeHelper";

export const typersMembers = syncedQueryWithContext(
  "typersMembers",
  type([
    {
      memberId: "string",
      orgId: "string",
      typers: "string[]",
    },
  ]),
  (_: SessionContext, { memberId, orgId, typers }) => {
    return builder.member
      .whereExists("organization", (q) =>
        q.where("id", "=", orgId).whereExists("members", (q) =>
          q
            .where("id", "=", memberId)
            .where("deactivated", "=", false)
            .whereExists("user", (q) =>
              q.where("firstName", "!=", "null").where("lastName", "!=", "null")
            )
        )
      )
      .where("id", "IN", typers)
      .related("user");
  }
);

export type TypersMembersResult = QueryResultType<typeof typersMembers>;
