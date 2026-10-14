import type { MemberRoleFilter } from "@reintersect/zero";
import { m } from "@reintersect/copy/messages";

export const isAdminRole = (role: string) => role === "owner" || role === "admin";

export const memberRoleLabel = (role: string) => {
  if (role === "owner") return m.common_labels_owner();
  if (role === "admin") return m.common_labels_admin();

  return m.common_labels_member();
};

export const matchesRoleFilter = (role: string, filter: MemberRoleFilter | undefined) =>
  filter === undefined || (filter === "admins") === isAdminRole(role);
