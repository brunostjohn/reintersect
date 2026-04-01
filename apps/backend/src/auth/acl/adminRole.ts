import { adminAc } from "better-auth/plugins/organization/access";
import { ac } from "@/auth/acl/permissions";

export const adminRole = ac.newRole({
  ...adminAc.statements,
  member: ["read", "create", "update", "delete"],
  stripeSubscription: ["read", "create", "update", "delete"],
  circle: ["read", "create"],
});
