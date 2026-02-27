import type { Query } from "@reintersect/database/zero";
import type { Schema } from "..";
import { activeMemberHavingActiveUserId } from "./member";

export const activeTeamMemberHavingActiveMemberIdAndUserId =
  <Q extends Query<"teamMember", Schema>>({
    memberId,
    userId,
    orgId,
  }: {
    memberId: string;
    userId: string;
    orgId: string;
  }) =>
  (q: Q) =>
    q
      .where("memberId", "=", memberId)
      .where("disabled", "=", false)
      .whereExists("member", activeMemberHavingActiveUserId({ userId, orgId }));

export const teamHavingActiveTeamMemberWithActiveMemberIdAndUserId =
  <Q extends Query<"team", Schema>>({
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
      "teamMembers",
      activeTeamMemberHavingActiveMemberIdAndUserId({ memberId, userId, orgId }),
    );
