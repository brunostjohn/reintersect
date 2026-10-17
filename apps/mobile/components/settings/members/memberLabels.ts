import type { WorkspaceInviteRowData, WorkspaceMemberRowData } from "./types";
import { m } from "@reintersect/copy/messages";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { Array, Duration, Predicate } from "effect";

const HOUR_MS = Duration.toMillis(Duration.hours(1));
const DAY_MS = Duration.toMillis(Duration.days(1));

interface MemberLockOptions {
  readonly role: string;
  readonly isMe: boolean;
}

export const memberRoleLabel = (role: string) => {
  if (role === "owner") return m.common_labels_owner();
  if (role === "admin") return m.common_labels_admin();

  return m.common_labels_member();
};

export const isMemberLocked = ({ role, isMe }: MemberLockOptions) => isMe || role === "owner";

export const roleBlockedReason = ({ role, isMe }: MemberLockOptions) => {
  if (role === "owner") return m.settings_workspace_members_role_blocked_owner();

  return isMe ? m.settings_workspace_members_role_blocked_self() : undefined;
};

export const removalBlockedReason = ({ role, isMe }: MemberLockOptions) => {
  if (role === "owner") return m.settings_workspace_members_remove_blocked_owner();

  return isMe ? m.settings_workspace_members_remove_blocked_self() : undefined;
};

export const memberName = (member: WorkspaceMemberRowData) => userDisplayName(member.user);

export const memberFirstName = (member: WorkspaceMemberRowData) =>
  member.user?.firstName?.trim() || memberName(member);

export const memberMetaLine = (member: WorkspaceMemberRowData) =>
  Array.join(
    Array.filter([memberRoleLabel(member.role), member.user?.email ?? null], Predicate.isNotNull),
    " · ",
  );

export const inviteExpiryLabel = (expiresAt: number, now: number) => {
  const remaining = expiresAt - now;

  if (remaining <= 0) return m.common_status_expired();
  if (remaining < DAY_MS) {
    return m.settings_workspace_invite_row_expires_hours({ count: Math.ceil(remaining / HOUR_MS) });
  }

  return m.settings_workspace_invite_row_expires_days({ count: Math.ceil(remaining / DAY_MS) });
};

export const inviteMetaLine = (invitation: WorkspaceInviteRowData, now: number) =>
  Array.join(
    Array.filter(
      [
        memberRoleLabel(invitation.role ?? "member"),
        invitation.user
          ? m.settings_workspace_invite_row_invited_by({ name: userDisplayName(invitation.user) })
          : null,
        inviteExpiryLabel(invitation.expiresAt, now),
      ],
      Predicate.isNotNull,
    ),
    " · ",
  );
