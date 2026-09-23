import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type ShareConversation = NonNullable<QueryResultType<typeof queries.ai.conversation>>;

export type ShareOwner = NonNullable<ShareConversation["member"]>;
export type ShareCircleGrant = NonNullable<ShareConversation["sharedWithCircles"]>[number];
export type ShareMemberGrant = NonNullable<ShareConversation["sharedWithMembers"]>[number];
export type ShareOrgMember = QueryResultType<typeof queries.orgs.orgMembers>[number];
export type ShareCircleMembership = QueryResultType<typeof queries.circles.myCircles>[number];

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
