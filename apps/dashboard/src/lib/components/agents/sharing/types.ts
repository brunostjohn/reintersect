export interface ShareUser {
  name: string;
  firstName?: string | null;
  lastName?: string | null;
  image?: string | null;
}

export interface StagedMemberShare {
  kind: "member";
  memberId: string;
  user: ShareUser | null;
}

export interface StagedCircleShare {
  kind: "circle";
  teamId: string;
  name: string;
  emoji: string | null;
}

export type StagedShare = StagedMemberShare | StagedCircleShare;
