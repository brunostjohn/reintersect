import type { TeamVisibility } from "@reintersect/database/zero";
import type { CircleMember, MemberDrawerDetails } from "$lib/components/teams/membersTable/types";
import { queries } from "@reintersect/zero";
import { Debounced } from "runed";
import { useZeroQuery } from "$lib/components/zero";

const SEARCH_DEBOUNCE_MS = 200;
const MEMBERS_PER_PAGE = 10;

interface MembersTableOptions {
  slug: string;
}

class MembersTableController {
  #circleQuery;
  #debouncedSearchValue;
  #meMemberQuery;
  #membersQuery;
  #slug;

  #searchValue = $state("");
  #pageIndex = $state(0);
  #selectedMemberId = $state<string | null>(null);
  #memberDrawerOpen = $state(false);

  #members = $derived.by(() => {
    const fetchedMembers = this.#membersQuery.current.filter((member) => member?.member?.user);

    return fetchedMembers.toSorted((a, b) => {
      if (a.memberId === this.#meMemberQuery.current?.memberId) return -1;
      if (b.memberId === this.#meMemberQuery.current?.memberId) return 1;

      return (a.member?.user?.name ?? "").localeCompare(b.member?.user?.name ?? "", undefined, {
        sensitivity: "base",
      });
    });
  });

  #pageCount = $derived(Math.ceil(this.#members.length / MEMBERS_PER_PAGE));
  #boundedPageIndex = $derived(Math.min(this.#pageIndex, Math.max(0, this.#pageCount - 1)));
  #pageMembers = $derived(
    this.#members.slice(
      this.#boundedPageIndex * MEMBERS_PER_PAGE,
      (this.#boundedPageIndex + 1) * MEMBERS_PER_PAGE,
    ),
  );
  #selectedMember = $derived(
    this.#members.find((member) => member.member?.id === this.#selectedMemberId),
  );
  #liveMemberDetails = $derived.by(() => {
    const teamMember = this.#selectedMember;
    const member = teamMember?.member;
    const user = member?.user;
    if (!(teamMember && member && user)) return undefined;

    return {
      email: user.email,
      firstName: user.firstName ?? "",
      lastName: user.lastName ?? "",
      memberId: member.id,
      memberRole: teamMember.role,
      subtitle: member.subtitle,
      user,
    } satisfies MemberDrawerDetails;
  });

  #latchedMemberDetails = $state.raw<MemberDrawerDetails | undefined>();

  constructor(options: () => MembersTableOptions) {
    this.#slug = $derived(options().slug);
    this.#debouncedSearchValue = new Debounced(() => this.#searchValue, SEARCH_DEBOUNCE_MS);
    this.#circleQuery = useZeroQuery(() => queries.circles.thisCircle({ circleSlug: this.#slug }));
    this.#meMemberQuery = useZeroQuery(() => queries.circles.meMember({ teamSlug: this.#slug }));
    this.#membersQuery = useZeroQuery(() =>
      queries.circles.members({
        circleSlug: this.#slug,
        searchValue: this.#debouncedSearchValue.current.trim() || undefined,
      }),
    );

    $effect(() => {
      const live = this.#liveMemberDetails;
      if (!live) return;

      this.#latchedMemberDetails = live;
    });

    $effect(() => {
      if (!(this.#selectedMemberId && this.#membersQuery.complete) || this.#selectedMember) return;

      this.#memberDrawerOpen = false;
      this.#selectedMemberId = null;
    });

    $effect(() => {
      if (this.#pageIndex === this.#boundedPageIndex) return;

      this.#pageIndex = this.#boundedPageIndex;
    });
  }

  get canGoNext() {
    return this.#boundedPageIndex < this.#pageCount - 1;
  }

  get canGoPrevious() {
    return this.#boundedPageIndex > 0;
  }

  get controlsDisabled() {
    return this.#membersQuery.loading || Boolean(this.#membersQuery.error);
  }

  get hasError() {
    return Boolean(
      this.#circleQuery.error ?? this.#meMemberQuery.error ?? this.#membersQuery.error,
    );
  }

  get loading() {
    return this.#membersQuery.loading;
  }

  get memberDrawerOpen() {
    return this.#memberDrawerOpen;
  }

  set memberDrawerOpen(value: boolean) {
    this.#memberDrawerOpen = value;
  }

  get members() {
    return this.#members;
  }

  get myRole() {
    return this.#meMemberQuery.current?.role ?? "member";
  }

  get pageCount() {
    return this.#pageCount;
  }

  get pageMembers() {
    return this.#pageMembers;
  }

  get refreshing() {
    return (
      this.#circleQuery.incompleteWithData ||
      this.#meMemberQuery.incompleteWithData ||
      this.#membersQuery.incompleteWithData
    );
  }

  get searchValue() {
    return this.#searchValue;
  }

  set searchValue(value: string) {
    this.#searchValue = value;
    this.#pageIndex = 0;
  }

  get selectedMemberDetails() {
    return this.#liveMemberDetails ?? this.#latchedMemberDetails;
  }

  get slug() {
    return this.#slug;
  }

  get visibility(): TeamVisibility {
    return this.#circleQuery.current?.visibility ?? "public";
  }

  nextPage = () => {
    if (!this.canGoNext) return;
    this.#pageIndex = this.#boundedPageIndex + 1;
  };

  openMemberDrawer = (member: CircleMember) => {
    this.#selectedMemberId = member.member?.id ?? null;
    this.#memberDrawerOpen = Boolean(this.#selectedMemberId);
  };

  previousPage = () => {
    if (!this.canGoPrevious) return;
    this.#pageIndex = this.#boundedPageIndex - 1;
  };
}

export const useMembersTable = (options: () => MembersTableOptions) =>
  new MembersTableController(options);

export type { MembersTableController };
