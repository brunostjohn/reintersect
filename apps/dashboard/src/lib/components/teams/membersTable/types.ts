import type { QueryResultType, TeamRole } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";

export type CircleMember = QueryResultType<typeof queries.circles.members>[number];

export interface MemberDrawerDetails {
  email: string;
  firstName: string;
  lastName: string;
  memberId: string;
  memberRole: TeamRole;
  subtitle?: string | null;
}
