import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { builder, SessionContext } from "..";
import { zeroType as type } from "./typeHelper";

export const findTeamBySlug = syncedQueryWithContext(
  "findTeamBySlug",
  type([
    {
      memberId: "string",
      orgId: "string",
      teamSlug: "string",
    },
  ]),
  (_: SessionContext, { memberId, orgId, teamSlug }) => {
    return builder.team
      .where("slug", "=", teamSlug)
      .where("orgId", "=", orgId)
      .whereExists("teamMembers", (q) =>
        q
          .where("memberId", "=", memberId)
          .where("disabled", "=", false)
          .whereExists("member", (q) =>
            q
              .where("deactivated", "=", false)
              .whereExists("user", (q) =>
                q.where("firstName", "!=", "null").where("lastName", "!=", "null")
              )
          )
      );
  }
);

export type FindTeamBySlugResult = QueryResultType<typeof findTeamBySlug>;
