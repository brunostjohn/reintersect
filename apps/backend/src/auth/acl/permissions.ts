import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/organization/access";

export const statement = {
  ...defaultStatements,
  circle: ["read", "create"],
  member: ["read", "create", "update", "delete"],
  stripeSubscription: ["read", "create", "update", "delete"],
} as const;

export const ac = createAccessControl(statement);
