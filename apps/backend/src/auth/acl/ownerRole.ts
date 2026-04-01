import { adminRole } from "@/auth/acl/adminRole";
import { ac } from "@/auth/acl/permissions";

export const ownerRole = ac.newRole({
  ...adminRole.statements,
});
