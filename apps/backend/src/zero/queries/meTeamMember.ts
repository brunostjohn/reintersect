import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { z } from "zod";
import { builder, SessionContext } from "..";

export const meTeamMember = syncedQueryWithContext(
  "meTeamMember",
  z.tuple([z.string()]),
  ({ memberId }: SessionContext, teamSlug) => {
    return builder.teamMember
      .where("memberId", "=", memberId)
      .whereExists("team", (q) => q.where("slug", "=", teamSlug))
      .one();
  }
);

export type MeTeamMemberResult = QueryResultType<typeof meTeamMember>;
