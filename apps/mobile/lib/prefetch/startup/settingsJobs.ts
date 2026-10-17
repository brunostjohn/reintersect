import type { PrefetchJob, Zero } from "@/lib/prefetch/types";
import {
  getWorkspaceMembersCountQuery,
  getWorkspaceMembersPageQuery,
  queries,
  WORKSPACE_MEMBERS_PAGE_SIZE,
} from "@reintersect/zero";
import { pinsSelf, roleForFilter } from "@/components/settings/members/membersFilters";
import { PREFETCH_TTL } from "@/lib/prefetch/types";

const BACKGROUND = { ttl: PREFETCH_TTL.background };

const MEMBERS_DEFAULT_FILTER = null;
const MEMBERS_NO_SEARCH = "";

export const settingsAdminJob = () =>
  ({
    key: "settings:admin-index",
    priority: "background",
    run: (zero: Zero) => [
      zero.preload(queries.orgs.pendingInvitations({ search: undefined }), BACKGROUND),
      zero.preload(
        getWorkspaceMembersPageQuery({
          search: undefined,
          role: roleForFilter(MEMBERS_DEFAULT_FILTER),
          excludeSelf: pinsSelf(MEMBERS_DEFAULT_FILTER, MEMBERS_NO_SEARCH) || undefined,
          dir: "backward",
          limit: WORKSPACE_MEMBERS_PAGE_SIZE,
          start: null,
        }),
        BACKGROUND,
      ),
      zero.preload(getWorkspaceMembersCountQuery(), BACKGROUND),
      zero.preload(getWorkspaceMembersCountQuery("admins"), BACKGROUND),
      zero.preload(getWorkspaceMembersCountQuery("members"), BACKGROUND),
    ],
  }) satisfies PrefetchJob;
