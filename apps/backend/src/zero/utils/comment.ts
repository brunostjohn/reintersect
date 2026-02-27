import type { Query } from "@reintersect/database/zero";
import type { Schema } from "..";
import { postHavingTeamWithActiveTeamMemberWithActiveMemberIdAndUserId } from "./post";

export const commentHavingActiveTeamMemberWithActiveMemberIdAndUserId =
  <Q extends Query<"teamMessageBoardPostComment", Schema>>({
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
      "post",
      postHavingTeamWithActiveTeamMemberWithActiveMemberIdAndUserId({ memberId, userId, orgId }),
    );
