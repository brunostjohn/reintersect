import { z } from "zod";
import { builder, SessionContext, SyncedQueryOutput } from "..";
import { syncedQueryWithContext } from "@rocicorp/zero";

export const circleById = syncedQueryWithContext(
  "circleById",
  z.tuple([z.string()]),
  ({ memberId }: SessionContext, circleId) => {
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

export type CircleByIdResult = SyncedQueryOutput<typeof circleById>;
