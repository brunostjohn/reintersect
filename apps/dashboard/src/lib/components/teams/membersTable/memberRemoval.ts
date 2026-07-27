import type { TeamRole, TeamVisibility } from "@reintersect/database/zero";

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
    return "Members cannot be removed from a public circle.";
  }
  if (memberRole === "owner") {
    return "Owners cannot be removed from a circle.";
  }
  if (isMe) {
    return "Use Leave Circle to remove yourself.";
  }

  return undefined;
};
