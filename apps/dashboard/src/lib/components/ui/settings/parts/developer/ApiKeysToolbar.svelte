<script lang="ts">
  import type { ApiKeyAccess } from "@reintersect/effect/schema";
  import type { SettingsFilterGroup } from "$lib/components/ui/settings/parts/list/types";
  import type { ApiKeyFiltersState } from "./apiKeyFilters.svelte";
  import type { countApiKeyRows } from "./apiKeyTable";
  import type { ApiKeyStatusFilter } from "./types";
  import { m } from "@reintersect/copy/messages";
  import SettingsFilterMenu from "$lib/components/ui/settings/parts/list/SettingsFilterMenu.svelte";
  import SettingsListToolbar from "$lib/components/ui/settings/parts/list/SettingsListToolbar.svelte";
  import SettingsSearchField from "$lib/components/ui/settings/parts/list/SettingsSearchField.svelte";

  interface Props {
    filters: ApiKeyFiltersState;
    counts: ReturnType<typeof countApiKeyRows>;
    visibleCount: number | undefined;
  }

  const { filters, counts, visibleCount }: Props = $props();

  const STATUS_LABELS: Record<ApiKeyStatusFilter, () => string> = {
    all: m.common_labels_all,
    active: m.settings_user_api_keys_filter_active,
    expired: m.common_status_expired,
    revoked: m.common_status_revoked,
  };

  const ACCESS_LABELS: Record<ApiKeyAccess | "any", () => string> = {
    any: m.settings_user_api_keys_filter_any_access,
    read: m.common_labels_read_only,
    readWrite: m.common_labels_read_and_write,
  };

  const countOf = (count: number) => (count > 0 ? String(count) : undefined);

  const statusOption = (status: ApiKeyStatusFilter) => ({
    value: status,
    label: STATUS_LABELS[status](),
    count: countOf(counts[status]),
    onselect: () => {
      filters.status = status;
    },
  });

  const accessOption = (access: ApiKeyAccess | null) => ({
    value: access ?? "any",
    label: ACCESS_LABELS[access ?? "any"](),
    count: countOf(access === null ? counts.all : counts[access]),
    onselect: () => {
      filters.access = access;
    },
  });

  const groups = $derived<ReadonlyArray<SettingsFilterGroup>>([
    {
      id: "status",
      heading: m.settings_user_api_keys_filter_status(),
      value: filters.status,
      options: [
        statusOption("active"),
        statusOption("expired"),
        statusOption("revoked"),
        statusOption("all"),
      ],
    },
    {
      id: "access",
      heading: m.common_labels_access(),
      value: filters.access ?? "any",
      options: [accessOption(null), accessOption("read"), accessOption("readWrite")],
    },
  ]);
  const triggerLabel = $derived(
    filters.access === null
      ? STATUS_LABELS[filters.status]()
      : m.settings_user_api_keys_filter_trigger({
          status: STATUS_LABELS[filters.status](),
          access: ACCESS_LABELS[filters.access](),
        }),
  );
  const countLabel = $derived(
    filters.search.active || visibleCount === undefined
      ? undefined
      : m.settings_user_api_keys_count({ count: visibleCount }),
  );
</script>

<SettingsListToolbar count={countLabel}>
  {#snippet filter()}
    <SettingsFilterMenu
      label={triggerLabel}
      menuLabel={m.settings_user_api_keys_filter_label()}
      active={filters.narrowed}
      {groups}
    />
  {/snippet}
  {#snippet search()}
    <SettingsSearchField
      bind:value={filters.search.value}
      placeholder={m.settings_user_api_keys_search_placeholder()}
    />
  {/snippet}
</SettingsListToolbar>
