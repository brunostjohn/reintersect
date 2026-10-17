import type { MemberPresenceSource } from "@reintersect/zero/helpers";
import type { MemberRowUser } from "$lib/components/ui/settings/parts/members/types";

export const WORKSPACE_MEMBERS_FILTERS = ["admins", "members", "pending"] as const;

export type WorkspaceMembersFilter = (typeof WORKSPACE_MEMBERS_FILTERS)[number];

export interface CreatedAtStartRow {
  readonly id: string;
  readonly createdAt: number;
}

export interface WorkspaceMemberRowData extends MemberPresenceSource {
  readonly id: string;
  readonly role: string;
  readonly subtitle?: string | null;
  readonly user?: MemberRowUser;
}

export interface InviterName {
  readonly firstName?: string | null;
  readonly lastName?: string | null;
  readonly name?: string | null;
}

export interface WorkspaceInviteRowData {
  readonly id: string;
  readonly email: string;
  readonly role?: string | null;
  readonly expiresAt: number;
  readonly user?: InviterName;
}
