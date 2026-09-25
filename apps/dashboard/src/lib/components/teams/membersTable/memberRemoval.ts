import type { TeamRole, TeamVisibility } from "@reintersect/database/zero";
import { m } from "@reintersect/copy/messages";

interface GetMemberRemovalBlockedReasonOptions {
  isMe: boolean;
  memberRole: TeamRole;
  visibility: TeamVisibility;
}

export const getMemberRemovalBlockedReason = ({
  isMe,
  memberRole,
  visibility,
}: GetMemberRemovalBlockedReasonOptions) => {
  if (visibility === "public") {
    return m.circles_members_remove_blocked_public();
  }
  if (memberRole === "owner") {
    return m.circles_members_remove_blocked_owner();
  }
  if (isMe) {
    return m.circles_members_remove_blocked_self();
  }

  return undefined;
};
