import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { builder, SessionContext } from "..";
import { zeroType as type } from "./typeHelper";

export const thisCircle = syncedQueryWithContext(
  "thisCircle",
  type([
    {
      memberId: "string",
      orgId: "string",
      circleSlug: "string",
    },
  ]),
  (_: SessionContext, { memberId, orgId, circleSlug }) => {
    return builder.team
      .where("slug", "=", circleSlug)
      .where("orgId", "=", orgId)
      .whereExists("teamMembers", (q) =>
        q
          .where("memberId", "=", memberId)
          .where("disabled", "=", false)
          .whereExists("member", (q) => q.where("deactivated", "=", false))
      )
      .related("teamMembers", (q) =>
        q
          .where("disabled", "=", false)
          .whereExists("member", (q) => q.where("deactivated", "=", false))
          .related("member", (q) => q.related("user").one())
          .where("memberId", "!=", memberId)
          .orderBy("createdAt", "desc")
      )
      .one();
  }
);

export type ThisCircleResult = QueryResultType<typeof thisCircle>;
