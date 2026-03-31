import { ac } from "@/auth/acl/permissions";

export const memberRole = ac.newRole({
  member: ["read", "update"],
  stripeSubscription: ["read"],
  circle: ["read"],
});
