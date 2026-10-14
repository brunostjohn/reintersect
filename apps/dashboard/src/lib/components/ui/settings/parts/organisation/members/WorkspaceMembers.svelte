<script lang="ts">
  import type { SettingsFilterGroup } from "$lib/components/ui/settings/parts/list/types";
  import type { WorkspaceMembersFilter } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { MEMBER_COUNT_LIMIT } from "@reintersect/zero";
  import SettingsFilterMenu from "$lib/components/ui/settings/parts/list/SettingsFilterMenu.svelte";
  import SettingsListToolbar from "$lib/components/ui/settings/parts/list/SettingsListToolbar.svelte";
  import SettingsSearchField from "$lib/components/ui/settings/parts/list/SettingsSearchField.svelte";
  import InvitePopover from "$lib/components/ui/settings/parts/organisation/membersTable/invitePopover.svelte";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import PendingInvitesNudge from "./PendingInvitesNudge.svelte";
  import WorkspaceInvitesList from "./WorkspaceInvitesList.svelte";
  import WorkspaceMembersList from "./WorkspaceMembersList.svelte";
  import { useWorkspaceMembersState } from "./workspaceMembersState.svelte";

  const list = useWorkspaceMembersState();

  const FILTER_LABELS: Record<WorkspaceMembersFilter | "all", () => string> = {
    all: m.common_labels_all,
    admins: m.settings_workspace_members_filter_admins,
    members: m.common_labels_members,
    pending: m.settings_workspace_members_filter_pending,
  };

  const choose = (filter: WorkspaceMembersFilter | null) => () => {
    list.filter = filter;
  };

  const selected = $derived(list.filter ?? "all");
  const filterGroups = $derived<ReadonlyArray<SettingsFilterGroup>>([
    {
      id: "members",
      value: selected,
      options: [
        {
          value: "all",
          label: FILTER_LABELS.all(),
          count: list.counts.all,
          onselect: choose(null),
        },
        {
          value: "admins",
          label: FILTER_LABELS.admins(),
          count: list.counts.admins,
          onselect: choose("admins"),
        },
        {
          value: "members",
          label: FILTER_LABELS.members(),
          count: list.counts.members,
          onselect: choose("members"),
        },
        {
          value: "pending",
          label: FILTER_LABELS.pending(),
          count: list.pendingInviteCount > 0 ? list.counts.pending : undefined,
          onselect: choose("pending"),
        },
      ],
    },
  ]);
  const countLabel = $derived.by(() => {
    const length = list.filterCountLength;

    if (list.search.active || length === undefined) return undefined;
    if (list.pending) return m.settings_workspace_members_pending_count({ count: length });
    if (length >= MEMBER_COUNT_LIMIT) {
      return m.settings_workspace_members_count_capped({ count: MEMBER_COUNT_LIMIT - 1 });
    }

    return m.settings_workspace_members_count({ count: length });
  });
</script>

<SettingsPageShell
  title={m.common_labels_members()}
  description={m.settings_workspace_members_description()}
>
  {#snippet actions()}
    <InvitePopover />
  {/snippet}

  <div class="flex flex-col gap-3">
    <SettingsListToolbar count={countLabel}>
      {#snippet filter()}
        <SettingsFilterMenu
          label={FILTER_LABELS[selected]()}
          menuLabel={m.settings_workspace_members_filter_label()}
          active={list.filter !== null}
          groups={filterGroups}
        />
      {/snippet}
      {#snippet search()}
        <SettingsSearchField
          bind:value={list.search.value}
          placeholder={list.pending
            ? m.settings_workspace_invites_search_placeholder()
            : m.settings_workspace_members_search_placeholder()}
        />
      {/snippet}
    </SettingsListToolbar>

    {#if list.pending}
      <WorkspaceInvitesList {list} />
    {:else}
      {#if list.pendingInviteCount > 0 && !list.search.active}
        <PendingInvitesNudge
          count={list.pendingInviteCount}
          onclick={() => {
            list.filter = "pending";
          }}
        />
      {/if}
      <WorkspaceMembersList {list} />
    {/if}
  </div>
</SettingsPageShell>
