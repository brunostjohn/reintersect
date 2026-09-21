import type { QueryResultType, TeamRole } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type CircleMember = QueryResultType<typeof queries.circles.members>[number];
export type CircleMemberUser = NonNullable<NonNullable<CircleMember["member"]>["user"]>;

export interface MemberDrawerDetails {
  email: string;
  firstName: string;
  lastName: string;
  memberId: string;
  memberRole: TeamRole;
  subtitle?: string | null;
  user: CircleMemberUser;
}
