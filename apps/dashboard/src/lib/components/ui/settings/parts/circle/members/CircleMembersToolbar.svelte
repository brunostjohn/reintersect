<script lang="ts">
  import type { SettingsFilterGroup } from "$lib/components/ui/settings/parts/list/types";
  import type { CircleMembersState } from "./circleMembersState.svelte";
  import type { CircleMembersFilter } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { MEMBER_COUNT_LIMIT } from "@reintersect/zero";
  import SettingsFilterMenu from "$lib/components/ui/settings/parts/list/SettingsFilterMenu.svelte";
  import SettingsListToolbar from "$lib/components/ui/settings/parts/list/SettingsListToolbar.svelte";
  import SettingsSearchField from "$lib/components/ui/settings/parts/list/SettingsSearchField.svelte";

  interface Props {
    list: CircleMembersState;
  }

  const { list }: Props = $props();

  const FILTER_LABELS: Record<CircleMembersFilter | "all", () => string> = {
    all: m.common_labels_all,
    admins: m.settings_workspace_members_filter_admins,
    members: m.common_labels_members,
  };

  const choose = (filter: CircleMembersFilter | null) => () => {
    list.filter = filter;
  };

  const selected = $derived(list.filter ?? "all");
  const filterGroups = $derived<ReadonlyArray<SettingsFilterGroup>>([
    {
      id: "circle-members",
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
      ],
    },
  ]);
  const countLabel = $derived.by(() => {
    const length = list.filterCountLength;

    if (list.search.active || length === undefined) return undefined;
    if (length >= MEMBER_COUNT_LIMIT) {
      return m.settings_workspace_members_count_capped({ count: MEMBER_COUNT_LIMIT - 1 });
    }

    return m.settings_workspace_members_count({ count: length });
  });
</script>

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
      placeholder={m.settings_workspace_members_search_placeholder()}
    />
  {/snippet}
</SettingsListToolbar>
