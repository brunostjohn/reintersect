import { syncedQueryWithContext, type QueryResultType } from "@rocicorp/zero";
import { builder, SessionContext } from "..";
import { zeroType as type } from "./typeHelper";

export const meTeamMember = syncedQueryWithContext(
  "meTeamMember",
  type([
    {
      memberId: "string",
      teamSlug: "string",
    },
  ]),
  (_: SessionContext, { memberId, teamSlug }) => {
    return builder.teamMember
      .where("memberId", "=", memberId)
      .whereExists("team", (q) => q.where("slug", "=", teamSlug))
      .one();
  }
);

export type MeTeamMemberResult = QueryResultType<typeof meTeamMember>;
