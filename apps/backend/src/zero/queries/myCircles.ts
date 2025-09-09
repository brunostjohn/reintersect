import { syncedQueryWithContext } from "@rocicorp/zero";
import { builder, SessionContext } from "../";
import { z } from "zod";

export const myCircles = syncedQueryWithContext(
  "myCircles",
  z.tuple([]),
  ({ memberId }: SessionContext) => {
    return builder.teamMember
      .where("memberId", "=", memberId)
      .where("disabled", "=", false)
      .whereExists("member", (q) => q.where("deactivated", "=", false))
      .where("teamId", "!=", "null")
      .orderBy("createdAt", "desc")
      .related("team");
  }
);
