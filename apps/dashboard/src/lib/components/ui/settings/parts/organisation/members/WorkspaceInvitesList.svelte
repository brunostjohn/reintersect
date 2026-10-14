<script lang="ts">
  import type { WorkspaceInvitationPageRow } from "@reintersect/zero";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import type { CreatedAtStartRow } from "./types";
  import type { WorkspaceMembersState } from "./workspaceMembersState.svelte";
  import { m } from "@reintersect/copy/messages";
  import { WORKSPACE_INVITES_PAGE_SIZE } from "@reintersect/zero";
  import ListMessage from "$lib/components/agents/all/ListMessage.svelte";
  import SettingsListEmpty from "$lib/components/ui/settings/parts/list/SettingsListEmpty.svelte";
  import SettingsListError from "$lib/components/ui/settings/parts/list/SettingsListError.svelte";
  import SettingsVirtualCard from "$lib/components/ui/settings/parts/list/SettingsVirtualCard.svelte";
  import { MEMBER_ROW_SIZE } from "$lib/components/ui/settings/parts/members/constants";
  import InviteListRow from "./InviteListRow.svelte";
  import InviteListSkeleton from "./InviteListSkeleton.svelte";

  interface Props {
    list: WorkspaceMembersState;
  }

  const { list }: Props = $props();

  const now = Date.now();

  let controller =
    $state.raw<ZeroVirtualListController<WorkspaceInvitationPageRow, CreatedAtStartRow>>();
</script>

<SettingsVirtualCard
  bind:controller
  label={m.settings_workspace_members_filter_pending()}
  historyKey={list.inviteHistoryKey}
  listContextParams={list.listContextParams}
  getPageQuery={list.getInvitePageQuery}
  getSingleQuery={list.getInviteSingleQuery}
  toStartRow={list.toStartRow}
  getRowKey={list.getRowKey}
  pageSize={WORKSPACE_INVITES_PAGE_SIZE}
  itemSize={MEMBER_ROW_SIZE}
>
  {#snippet row(invitation, divided)}
    <InviteListRow
      {invitation}
      {divided}
      {now}
      oncancelled={(id) => controller?.remove([id])}
      onresent={(id) => controller?.refresh(id)}
    />
  {/snippet}

  {#snippet skeletonRows(framed)}
    <InviteListSkeleton {framed} />
  {/snippet}

  {#snippet errorState(framed)}
    <SettingsListError
      message={m.settings_workspace_invites_load_failed()}
      {framed}
      onretry={list.retry}
    />
  {/snippet}

  {#snippet emptyState()}
    {#if list.search.active}
      <ListMessage
        title={m.settings_workspace_invites_search_empty({ query: list.search.term })}
        action={m.common_actions_clear_search()}
        onaction={list.search.clear}
        class="py-12"
      />
    {:else}
      <SettingsListEmpty
        title={m.settings_workspace_invites_empty_title()}
        body={m.settings_workspace_invites_empty_body()}
      />
    {/if}
  {/snippet}
</SettingsVirtualCard>
