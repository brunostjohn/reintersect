import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/organization/access";

export const statement = {
  circle: ["create", "update", "delete"],
  ...defaultStatements,
  member: ["read", "create", "update", "delete"],
} as const;

export const ac = createAccessControl(statement);
