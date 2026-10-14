import type { WorkspaceInvitationPageRow, WorkspaceMemberPageRow } from "@reintersect/zero";
import type { GetPageQuery, GetSingleQuery } from "$lib/components/zero";
import type { CreatedAtStartRow, WorkspaceMembersFilter } from "./types";
import {
  getWorkspaceInvitesPageQuery,
  getWorkspaceMembersCountQuery,
  getWorkspaceMembersPageQuery,
  queries,
} from "@reintersect/zero";
import { parseAsStringLiteral, useQueryState } from "nuqs-svelte";
import { useAuthContext } from "$lib/components/authGuard/context";
import { cappedCount } from "$lib/components/ui/settings/parts/list/listCounts";
import { useSettingsListSearch } from "$lib/components/ui/settings/parts/list/listSearch.svelte";
import { useZeroQuery } from "$lib/components/zero";
import { WORKSPACE_MEMBERS_FILTERS } from "./types";

const LIST_TTL = "5m";

class WorkspaceMembersState {
  readonly #auth = useAuthContext();
  readonly #filterStore = useQueryState("filter", parseAsStringLiteral(WORKSPACE_MEMBERS_FILTERS));
  readonly #allCount = useZeroQuery(() => getWorkspaceMembersCountQuery());
  readonly #adminCount = useZeroQuery(() => getWorkspaceMembersCountQuery("admins"));
  readonly #memberCount = useZeroQuery(() => getWorkspaceMembersCountQuery("members"));
  readonly #pendingInvites = useZeroQuery(() =>
    queries.orgs.pendingInvitations({ search: undefined }),
  );

  readonly search = useSettingsListSearch();

  #retryEpoch = $state(0);

  get memberId() {
    return this.#auth.memberId;
  }

  get filter() {
    return this.#filterStore.current ?? null;
  }

  set filter(value: WorkspaceMembersFilter | null) {
    this.#filterStore.current = value;
  }

  get pending() {
    return this.filter === "pending";
  }

  get role() {
    const { filter } = this;

    return filter === "admins" || filter === "members" ? filter : undefined;
  }

  get pinsSelf() {
    return this.filter === null && !this.search.active;
  }

  get counts() {
    return {
      all: cappedCount(this.#allCount.current?.length),
      admins: cappedCount(this.#adminCount.current?.length),
      members: cappedCount(this.#memberCount.current?.length),
      pending: cappedCount(this.#pendingInvites.current?.length),
    };
  }

  get pendingInviteCount() {
    return this.#pendingInvites.current?.length ?? 0;
  }

  get filterCountLength() {
    const { filter } = this;

    if (filter === "pending") return this.#pendingInvites.current?.length;
    if (filter === "admins") return this.#adminCount.current?.length;
    if (filter === "members") return this.#memberCount.current?.length;

    return this.#allCount.current?.length;
  }

  get memberHistoryKey() {
    return `settings-members-${this.#auth.memberId}-${this.filter ?? "all"}`;
  }

  get inviteHistoryKey() {
    return `settings-invites-${this.#auth.memberId}`;
  }

  get listContextParams() {
    return {
      memberId: this.#auth.memberId,
      filter: this.filter,
      term: this.search.term,
      retryEpoch: this.#retryEpoch,
    };
  }

  get #filters() {
    return {
      search: this.search.term || undefined,
      role: this.role,
      excludeSelf: this.pinsSelf || undefined,
    };
  }

  getMemberPageQuery: GetPageQuery<WorkspaceMemberPageRow, CreatedAtStartRow> = ({
    limit,
    start,
    dir,
  }) => ({
    query: getWorkspaceMembersPageQuery({ ...this.#filters, dir, limit, start }),
    options: { ttl: LIST_TTL },
  });

  getMemberSingleQuery: GetSingleQuery<WorkspaceMemberPageRow> = ({ id }) => ({
    query: queries.orgs.memberRow({ id, ...this.#filters }),
    options: { ttl: LIST_TTL },
  });

  getInvitePageQuery: GetPageQuery<WorkspaceInvitationPageRow, CreatedAtStartRow> = ({
    limit,
    start,
    dir,
  }) => ({
    query: getWorkspaceInvitesPageQuery({
      search: this.search.term || undefined,
      dir,
      limit,
      start,
    }),
    options: { ttl: LIST_TTL },
  });

  getInviteSingleQuery: GetSingleQuery<WorkspaceInvitationPageRow> = ({ id }) => ({
    query: queries.orgs.invitationRow({ id, search: this.search.term || undefined }),
    options: { ttl: LIST_TTL },
  });

  toStartRow = ({ id, createdAt }: CreatedAtStartRow) => ({ id, createdAt });

  getRowKey = ({ id }: { readonly id: string }) => id;

  retry = () => {
    this.#retryEpoch += 1;
  };

  showEveryone = () => {
    this.filter = null;
  };
}

export const useWorkspaceMembersState = () => new WorkspaceMembersState();

export type { WorkspaceMembersState };
