<script lang="ts">
  import type { WorkspaceMemberPageRow } from "@reintersect/zero";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import type { CreatedAtStartRow, WorkspaceMemberRowData } from "./types";
  import type { WorkspaceMembersState } from "./workspaceMembersState.svelte";
  import { m } from "@reintersect/copy/messages";
  import { queries, WORKSPACE_MEMBERS_PAGE_SIZE } from "@reintersect/zero";
  import ListMessage from "$lib/components/agents/all/ListMessage.svelte";
  import SettingsListEmpty from "$lib/components/ui/settings/parts/list/SettingsListEmpty.svelte";
  import SettingsListError from "$lib/components/ui/settings/parts/list/SettingsListError.svelte";
  import SettingsVirtualCard from "$lib/components/ui/settings/parts/list/SettingsVirtualCard.svelte";
  import {
    MEMBER_ROW_SIZE,
    MEMBER_SKELETON_ROWS,
  } from "$lib/components/ui/settings/parts/members/constants";
  import MemberListSkeleton from "$lib/components/ui/settings/parts/members/MemberListSkeleton.svelte";
  import { matchesRoleFilter } from "$lib/components/ui/settings/parts/members/roles";
  import DeleteMemberDialog from "$lib/components/ui/settings/parts/organisation/membersTable/deleteMemberDialog.svelte";
  import MemberDrawer from "$lib/components/ui/settings/parts/organisation/membersTable/MemberDrawer.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import WorkspaceMemberRow from "./WorkspaceMemberRow.svelte";

  interface Props {
    list: WorkspaceMembersState;
  }

  const { list }: Props = $props();

  const meMemberQuery = useZeroQuery(() => queries.people.meMember());

  let controller =
    $state.raw<ZeroVirtualListController<WorkspaceMemberPageRow, CreatedAtStartRow>>();
  let drawerTarget = $state.raw<WorkspaceMemberRowData>();
  let drawerOpen = $state(false);
  let removalTarget = $state.raw<WorkspaceMemberRowData>();
  let removalOpen = $state(false);

  const me = $derived(list.pinsSelf ? meMemberQuery.current : undefined);
  const drawerMember = $derived(
    controller?.loadedRows.find(({ id }) => id === drawerTarget?.id) ??
      (me?.id === drawerTarget?.id ? me : undefined) ??
      drawerTarget,
  );
  const emptyCopy = $derived.by(() => {
    if (list.search.active) {
      return {
        title: m.settings_workspace_members_search_empty({ query: list.search.term }),
        action: m.common_actions_clear_search(),
        onaction: list.search.clear,
      };
    }

    if (list.filter === "admins") {
      return {
        title: m.settings_workspace_members_admins_empty(),
        action: m.settings_workspace_members_show_everyone(),
        onaction: list.showEveryone,
      };
    }

    if (list.filter === "members") {
      return {
        title: m.settings_workspace_members_members_empty(),
        action: m.settings_workspace_members_show_everyone(),
        onaction: list.showEveryone,
      };
    }

    return undefined;
  });

  const openDrawer = (member: WorkspaceMemberRowData) => {
    drawerTarget = member;
    drawerOpen = true;
  };

  const requestRemoval = (member: WorkspaceMemberRowData) => {
    removalTarget = member;
    removalOpen = true;
  };

  const syncRole = (memberId: string, role: string) => {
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

<SettingsVirtualCard
  bind:controller
  label={m.common_labels_members()}
  historyKey={list.memberHistoryKey}
  listContextParams={list.listContextParams}
  getPageQuery={list.getMemberPageQuery}
  getSingleQuery={list.getMemberSingleQuery}
  toStartRow={list.toStartRow}
  getRowKey={list.getRowKey}
  pageSize={WORKSPACE_MEMBERS_PAGE_SIZE}
  itemSize={MEMBER_ROW_SIZE}
  lead={me ? selfRow : undefined}
>
  {#snippet row(member, divided)}
    <WorkspaceMemberRow
      {member}
      isMe={member.id === list.memberId}
      {divided}
      onopen={() => openDrawer(member)}
      onremove={() => requestRemoval(member)}
      onrolechange={(role) => syncRole(member.id, role)}
    />
  {/snippet}

  {#snippet skeletonRows(framed)}
    <MemberListSkeleton
      label={m.settings_workspace_members_loading()}
      {framed}
      rows={skeletonRowCount(framed)}
    />
  {/snippet}

  {#snippet errorState(framed)}
    <SettingsListError
      message={m.settings_workspace_members_load_failed()}
      {framed}
      divided={!framed}
      onretry={list.retry}
    />
  {/snippet}

  {#snippet emptyState()}
    {#if emptyCopy}
      <ListMessage
        title={emptyCopy.title}
        action={emptyCopy.action}
        onaction={emptyCopy.onaction}
        class="py-12"
      />
    {:else}
      <SettingsListEmpty
        title={m.settings_workspace_members_empty_title()}
        body={m.settings_workspace_members_empty_body()}
      />
    {/if}
  {/snippet}
</SettingsVirtualCard>

{#snippet selfRow()}
  {#if me}
    <WorkspaceMemberRow member={me} isMe divided={false} onopen={() => openDrawer(me)} />
  {/if}
{/snippet}

{#if drawerMember}
  {#key drawerMember.id}
    <MemberDrawer
      member={drawerMember}
      bind:open={drawerOpen}
      onremoved={() => syncRemoval(drawerMember.id)}
      onrolechange={(role) => syncRole(drawerMember.id, role)}
    />
  {/key}
{/if}

{#if removalTarget}
  {#key removalTarget.id}
    <DeleteMemberDialog
      member={removalTarget}
      bind:open={removalOpen}
      onSuccess={() => {
        if (removalTarget) syncRemoval(removalTarget.id);
      }}
    />
  {/key}
{/if}
