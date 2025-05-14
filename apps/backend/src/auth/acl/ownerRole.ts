import { adminRole } from "./adminRole";
import { ac } from "./permissions";

export const ownerRole = ac.newRole({
  ...adminRole.statements,
});
