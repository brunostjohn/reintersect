import type { RoleInput } from "./rolePermissions";
import { queries } from "@reintersect/backend/zero";
import { useZeroQuery } from "$lib/components/zero";
import { hasCurrentRole } from "./rolePermissions";

class OrgPermissionsStore {
  #memberQuery;

  constructor() {
    this.#memberQuery = useZeroQuery(() => queries.people.meMember());
  }

  get query() {
    return this.#memberQuery;
  }

  get member() {
    return this.#memberQuery.current;
  }

  get role() {
    return this.member?.role;
  }

  hasRole = (role: RoleInput) => hasCurrentRole(this.role, role);
}

export const useOrgPermissions = () => new OrgPermissionsStore();
