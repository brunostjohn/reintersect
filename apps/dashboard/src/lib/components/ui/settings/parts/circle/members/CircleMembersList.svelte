<script lang="ts">
  import type { TeamRole } from "@reintersect/database/zero";
  import type { CircleMemberPageRow } from "@reintersect/zero";
  import type { MemberRowUser } from "$lib/components/ui/settings/parts/members/types";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import type { CircleMembersState } from "./circleMembersState.svelte";
  import type { JoinedAtStartRow } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { CIRCLE_MEMBERS_PAGE_SIZE, queries } from "@reintersect/zero";
  import ListMessage from "$lib/components/agents/all/ListMessage.svelte";
  import DeleteMemberDialog from "$lib/components/teams/membersTable/DeleteMemberDialog.svelte";
  import MemberDrawer from "$lib/components/teams/membersTable/MemberDrawer.svelte";
  import SettingsListError from "$lib/components/ui/settings/parts/list/SettingsListError.svelte";
  import SettingsVirtualCard from "$lib/components/ui/settings/parts/list/SettingsVirtualCard.svelte";
  import {
    MEMBER_ROW_SIZE,
    MEMBER_SKELETON_ROWS,
  } from "$lib/components/ui/settings/parts/members/constants";
  import MemberListSkeleton from "$lib/components/ui/settings/parts/members/MemberListSkeleton.svelte";
  import { matchesRoleFilter } from "$lib/components/ui/settings/parts/members/roles";
  import { useZeroQuery } from "$lib/components/zero";
  import CircleMemberRow from "./CircleMemberRow.svelte";
  import { useCircleMemberStatuses } from "./circleMemberStatuses.svelte";

  interface Props {
    list: CircleMembersState;
  }

  interface RowTargetMember {
    readonly subtitle?: string | null;
    readonly user?: MemberRowUser;
  }

  interface RowTarget {
    readonly memberId: string;
    readonly role: TeamRole;
    readonly member?: RowTargetMember;
  }

  const { list }: Props = $props();

  const meMemberQuery = useZeroQuery(() => queries.people.meMember());
  const statuses = useCircleMemberStatuses();

  let controller = $state.raw<ZeroVirtualListController<CircleMemberPageRow, JoinedAtStartRow>>();
  let drawerTargetId = $state<string>();
  let drawerOpen = $state(false);
  let removalTarget = $state.raw<RowTarget>();
  let removalOpen = $state(false);

  const self = $derived.by(() => {
    const me = meMemberQuery.current;
    const membership = list.myMembership;

    if (!(list.pinsSelf && me && membership?.joinedAt != null)) return undefined;

    return { memberId: me.id, role: membership.role, member: me };
  });
  const drawerTarget = $derived.by(() => {
    if (drawerTargetId === undefined) return undefined;
    if (self?.memberId === drawerTargetId) return self;

    return controller?.loadedRows.find(({ memberId }) => memberId === drawerTargetId);
  });
  const drawerDetails = $derived.by(() => {
    const user = drawerTarget?.member?.user;

    if (!(drawerTarget && user)) return undefined;

    return {
      email: user.email,
      firstName: user.firstName ?? "",
      lastName: user.lastName ?? "",
      memberId: drawerTarget.memberId,
      memberRole: drawerTarget.role,
      subtitle: drawerTarget.member?.subtitle,
      user,
    };
  });
  const emptyCopy = $derived.by(() => {
    if (list.search.active) {
      return {
        title: m.settings_workspace_members_search_empty({ query: list.search.term }),
        action: m.common_actions_clear_search(),
        onaction: list.search.clear,
      };
    }

    return {
      title:
        list.filter === "admins"
          ? m.settings_circle_members_admins_empty()
          : m.settings_circle_members_members_empty(),
      action: m.settings_workspace_members_show_everyone(),
      onaction: list.showEveryone,
    };
  });

  const syncRole = (memberId: string, role: TeamRole) => {
    if (matchesRoleFilter(role, list.role)) {
      controller?.refresh(memberId);
      return;
    }

    controller?.remove([memberId]);
  };

  const syncRemoval = (memberId: string) => {
    controller?.remove([memberId]);
  };

  const skeletonRowCount = (framed: boolean) => {
    const expected = Math.min(
      Math.max(list.filterCountLength ?? MEMBER_SKELETON_ROWS, 1),
      MEMBER_SKELETON_ROWS,
    );

    return framed ? expected : expected - 1;
  };
</script>

<div class="relative" data-circle-members-statuses={statuses.ready ? "ready" : "pending"}>
  <div class={[!statuses.ready && "invisible"]} inert={!statuses.ready}>
    <SettingsVirtualCard
      bind:controller
      label={m.common_labels_members()}
      historyKey={list.historyKey}
      listContextParams={list.listContextParams}
      getPageQuery={list.getPageQuery}
      getSingleQuery={list.getSingleQuery}
      toStartRow={list.toStartRow}
      getRowKey={list.getRowKey}
      pageSize={CIRCLE_MEMBERS_PAGE_SIZE}
      itemSize={MEMBER_ROW_SIZE}
      lead={self ? selfRow : undefined}
    >
      {#snippet row(teamMember, divided)}
        <CircleMemberRow
          memberId={teamMember.memberId}
          role={teamMember.role}
          member={teamMember.member}
          status={statuses.statusOf(teamMember.memberId)}
          isMe={teamMember.memberId === list.memberId}
          {divided}
          slug={list.slug}
          myRole={list.myRole}
          visibility={list.visibility}
          onopen={() => {
            drawerTargetId = teamMember.memberId;
            drawerOpen = true;
          }}
          onremove={() => {
            removalTarget = teamMember;
            removalOpen = true;
          }}
          onrolechange={(role) => syncRole(teamMember.memberId, role)}
        />
      {/snippet}

      {#snippet skeletonRows(framed)}
        <MemberListSkeleton
          label={m.circles_members_loading()}
          {framed}
          rows={skeletonRowCount(framed)}
        />
      {/snippet}

      {#snippet errorState(framed)}
        <SettingsListError
          message={m.circles_members_load_failed()}
          {framed}
          divided={!framed}
          onretry={list.retry}
        />
      {/snippet}

      {#snippet emptyState()}
        <ListMessage
          title={emptyCopy.title}
          action={emptyCopy.action}
          onaction={emptyCopy.onaction}
          class="py-12"
        />
      {/snippet}
    </SettingsVirtualCard>
  </div>

  {#if !statuses.ready}
    <div class="absolute inset-x-0 top-0">
      <MemberListSkeleton
        label={m.circles_members_loading()}
        framed
        rows={skeletonRowCount(true)}
      />
    </div>
  {/if}
</div>

{#snippet selfRow()}
  {#if self}
    <CircleMemberRow
      memberId={self.memberId}
      role={self.role}
      member={self.member}
      status={statuses.statusOf(self.memberId)}
      isMe
      divided={false}
      slug={list.slug}
      myRole={list.myRole}
      visibility={list.visibility}
      onopen={() => {
        drawerTargetId = self.memberId;
        drawerOpen = true;
      }}
    />
  {/if}
{/snippet}

{#if drawerDetails}
  {#key drawerDetails.memberId}
    <MemberDrawer
      member={drawerDetails}
      bind:open={drawerOpen}
      myRole={list.myRole}
      slug={list.slug}
      visibility={list.visibility}
      onremoved={() => syncRemoval(drawerDetails.memberId)}
      onrolechange={(role) => syncRole(drawerDetails.memberId, role)}
    />
  {/key}
{/if}

{#if removalTarget}
  {@const target = removalTarget}
  {#key target.memberId}
    <DeleteMemberDialog
      id={target.memberId}
      name={userDisplayName(target.member?.user)}
      slug={list.slug}
      bind:open={removalOpen}
      onSuccess={() => syncRemoval(target.memberId)}
    />
  {/key}
{/if}
