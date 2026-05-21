export type RoleInput = string | readonly string[];

export const hasCurrentRole = (currentRole: string | undefined, role: RoleInput) => {
  if (!currentRole) return false;
  if (typeof role === "string") return currentRole === role;
  return role.includes(currentRole);
};
