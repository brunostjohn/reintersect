import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { builder, SessionContext } from "../";
import { zeroType as type } from "./typeHelper";

export const myCircles = syncedQueryWithContext(
  "myCircles",
  type([{ memberId: "string" }]),
  (_: SessionContext, { memberId }) => {
    return builder.teamMember
      .where("memberId", "=", memberId)
      .where("disabled", "=", false)
      .whereExists("member", (q) => q.where("deactivated", "=", false))
      .where("teamId", "!=", "null")
      .orderBy("createdAt", "desc")
      .related("team");
  }
);

export type MyCirclesResult = QueryResultType<typeof myCircles>;
