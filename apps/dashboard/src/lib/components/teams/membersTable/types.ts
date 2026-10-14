import type { TeamRole } from "@reintersect/database/zero";
import type { MemberRowUser } from "$lib/components/ui/settings/parts/members/types";

export interface MemberDrawerDetails {
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly memberId: string;
  readonly memberRole: TeamRole;
  readonly subtitle?: string | null;
  readonly user: MemberRowUser;
}
