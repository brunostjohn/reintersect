import type { RoleInput } from "./rolePermissions";
import { queries } from "@reintersect/backend/zero";
import { useZeroQuery } from "$lib/components/zero";
import { hasCurrentRole } from "./rolePermissions";

interface UseCirclePermissionsOptions {
  slug: string;
}

class CirclePermissionsStore {
  #slug;
  #memberQuery;

  constructor(options: () => UseCirclePermissionsOptions) {
    this.#slug = $derived(options().slug);
    this.#memberQuery = useZeroQuery(() => queries.circles.meMember({ teamSlug: this.#slug }));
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

export const useCirclePermissions = (options: () => UseCirclePermissionsOptions) =>
  new CirclePermissionsStore(options);
