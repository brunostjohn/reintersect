import { adminAc } from "better-auth/plugins/organization/access";
import { ac } from "./permissions";

export const adminRole = ac.newRole({
  ...adminAc.statements,
  member: ["read", "create", "update", "delete"],
});
