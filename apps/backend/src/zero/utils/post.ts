import type { Query } from "@reintersect/database/zero";
import type { Schema } from "..";
import { teamHavingActiveTeamMemberWithActiveMemberIdAndUserId } from "./teamMember";

export const postHavingTeamWithActiveTeamMemberWithActiveMemberIdAndUserId =
  <Q extends Query<"teamMessageBoardPost", Schema>>({
    memberId,
    userId,
    orgId,
  }: {
    memberId: string;
    userId: string;
    orgId: string;
  }) =>
  (q: Q) =>
    q.whereExists(
      "team",
      teamHavingActiveTeamMemberWithActiveMemberIdAndUserId({ memberId, userId, orgId }),
    );
