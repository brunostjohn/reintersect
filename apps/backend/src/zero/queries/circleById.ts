import { builder, SessionContext } from "..";
import { type QueryResultType, syncedQueryWithContext } from "@rocicorp/zero";
import { zeroType as type } from "./typeHelper";

export const circleById = syncedQueryWithContext(
  "circleById",
  type([
    {
      circleId: "string",
      memberId: "string",
    },
  ]),
  (_: SessionContext, { circleId, memberId }) => {
    return builder.team
      .where("id", "=", circleId)
      .whereExists("teamMembers", (q) =>
        q
          .where("memberId", "=", memberId)
          .where("disabled", "=", false)
          .whereExists("member", (q) => q.where("deactivated", "=", false))
      )
      .one();
  }
);

export type CircleByIdResult = QueryResultType<typeof circleById>;
