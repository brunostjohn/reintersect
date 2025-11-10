import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { builder, SessionContext } from "..";
import { zeroType as type } from "./typeHelper";

export const meMember = syncedQueryWithContext(
  "meMember",
  type([
    {
      memberId: "string",
    },
  ]),
  (_: SessionContext, { memberId }) => {
    return builder.member
      .where("id", "=", memberId)
      .where("deactivated", "=", false)
      .whereExists("user", (q) =>
        q.where("firstName", "!=", "null").where("lastName", "!=", "null")
      )
      .related("user")
      .one();
  }
);

export type MeMemberResult = QueryResultType<typeof meMember>;
