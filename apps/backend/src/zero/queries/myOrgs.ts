import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { builder, SessionContext } from "..";
import { zeroType as type } from "./typeHelper";

export const myOrgs = syncedQueryWithContext(
  "myOrgs",
  type([
    {
      userId: "string",
      memberId: "string",
    },
  ]),
  (_: SessionContext, { userId, memberId }) => {
    return builder.organization
      .whereExists("members", (q) =>
        q
          .whereExists("user", (q) =>
            q
              .where("id", "=", userId)
              .where("firstName", "!=", "null")
              .where("lastName", "!=", "null")
          )
          .where("deactivated", "=", false)
      )
      .related("members", (q) =>
        q.where("deactivated", "=", false).where("id", "=", memberId).one()
      );
  }
);

export type MyOrgsResult = QueryResultType<typeof myOrgs>;
