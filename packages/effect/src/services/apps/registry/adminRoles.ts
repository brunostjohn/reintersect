import { Array } from "effect";

export const ADMIN_ROLES = ["owner", "admin"] as const;

export const isAdminRole = (role: string) => Array.contains<string>(ADMIN_ROLES, role);
