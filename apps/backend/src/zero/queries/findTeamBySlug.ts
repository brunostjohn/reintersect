import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { z } from "zod";
import { builder, SessionContext } from "..";

export const findTeamBySlug = syncedQueryWithContext(
  "findTeamBySlug",
  z.tuple([z.string()]),
  ({ memberId, orgId }: SessionContext, teamSlug) => {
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
