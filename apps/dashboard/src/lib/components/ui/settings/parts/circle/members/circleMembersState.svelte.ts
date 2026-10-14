import type { CircleMemberPageRow } from "@reintersect/zero";
import type { GetPageQuery, GetSingleQuery } from "$lib/components/zero";
import type { CircleMembersFilter, JoinedAtStartRow } from "./types";
import { getCircleMembersCountQuery, getCircleMembersPageQuery, queries } from "@reintersect/zero";
import { parseAsStringLiteral, useQueryState } from "nuqs-svelte";
import { useAuthContext } from "$lib/components/authGuard/context";
import { cappedCount } from "$lib/components/ui/settings/parts/list/listCounts";
import { useSettingsListSearch } from "$lib/components/ui/settings/parts/list/listSearch.svelte";
import { isAdminRole } from "$lib/components/ui/settings/parts/members/roles";
import { useZeroQuery } from "$lib/components/zero";
import { CIRCLE_MEMBERS_FILTERS } from "./types";

const LIST_TTL = "5m";

interface CircleMembersOptions {
  readonly slug: string;
}

class CircleMembersState {
  readonly #auth = useAuthContext();
  readonly #options: () => CircleMembersOptions;
  readonly #filterStore = useQueryState("filter", parseAsStringLiteral(CIRCLE_MEMBERS_FILTERS));
  readonly #circle;
  readonly #membership;
  readonly #allCount;
  readonly #adminCount;
  readonly #memberCount;

  readonly search = useSettingsListSearch();

  #retryEpoch = $state(0);

  constructor(options: () => CircleMembersOptions) {
    this.#options = options;
    this.#circle = useZeroQuery(() => queries.circles.findBySlug({ teamSlug: this.slug }));
    this.#membership = useZeroQuery(() => queries.circles.meMember({ teamSlug: this.slug }));
    this.#allCount = useZeroQuery(() => getCircleMembersCountQuery({ circleSlug: this.slug }));
    this.#adminCount = useZeroQuery(() =>
      getCircleMembersCountQuery({ circleSlug: this.slug, role: "admins" }),
    );
    this.#memberCount = useZeroQuery(() =>
      getCircleMembersCountQuery({ circleSlug: this.slug, role: "members" }),
    );
  }

  get slug() {
    return this.#options().slug;
  }

  get memberId() {
    return this.#auth.memberId;
  }

  get filter() {
    return this.#filterStore.current ?? null;
  }

  set filter(value: CircleMembersFilter | null) {
    this.#filterStore.current = value;
  }

  get role() {
    return this.filter ?? undefined;
  }

  get pinsSelf() {
    return this.filter === null && !this.search.active;
  }

  get myRole() {
    return this.#membership.current?.role ?? "member";
  }

  get canManage() {
    return isAdminRole(this.myRole);
  }

  get visibility() {
    return this.#circle.current?.visibility ?? "public";
  }

  get circleId() {
    const circle = this.#circle.current;

    return circle?.slug === this.slug ? circle.id : undefined;
  }

  get myMembership() {
    return this.#membership.current;
  }

  get counts() {
    return {
      all: cappedCount(this.#allCount.current?.length),
      admins: cappedCount(this.#adminCount.current?.length),
      members: cappedCount(this.#memberCount.current?.length),
    };
  }

  get filterCountLength() {
    const { filter } = this;

    if (filter === "admins") return this.#adminCount.current?.length;
    if (filter === "members") return this.#memberCount.current?.length;

    return this.#allCount.current?.length;
  }

  get historyKey() {
    return `settings-circle-members-${this.slug}-${this.filter ?? "all"}`;
  }

  get listContextParams() {
    return {
      slug: this.slug,
      memberId: this.#auth.memberId,
      filter: this.filter,
      term: this.search.term,
      retryEpoch: this.#retryEpoch,
    };
  }

  get #filters() {
    return {
      circleSlug: this.slug,
      search: this.search.term || undefined,
      role: this.role,
      excludeSelf: this.pinsSelf || undefined,
    };
  }

  getPageQuery: GetPageQuery<CircleMemberPageRow, JoinedAtStartRow> = ({ limit, start, dir }) => ({
    query: getCircleMembersPageQuery({ ...this.#filters, dir, limit, start }),
    options: { ttl: LIST_TTL },
  });

  getSingleQuery: GetSingleQuery<CircleMemberPageRow> = ({ id }) => ({
    query: queries.circles.memberRow({ ...this.#filters, memberId: id }),
    options: { ttl: LIST_TTL },
  });

  toStartRow = ({ id, joinedAt }: CircleMemberPageRow) => ({ id, joinedAt: joinedAt ?? 0 });

  getRowKey = ({ memberId }: CircleMemberPageRow) => memberId;

  retry = () => {
    this.#retryEpoch += 1;
  };

  showEveryone = () => {
    this.filter = null;
  };
}

export const useCircleMembersState = (options: () => CircleMembersOptions) =>
  new CircleMembersState(options);

export type { CircleMembersState };
