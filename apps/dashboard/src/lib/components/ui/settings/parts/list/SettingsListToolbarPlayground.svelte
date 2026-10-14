<script lang="ts">
  import type { SettingsFilterGroup } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { Tooltip } from "@reintersect/ui";
  import { untrack } from "svelte";
  import SettingsFilterMenu from "./SettingsFilterMenu.svelte";
  import SettingsListToolbar from "./SettingsListToolbar.svelte";
  import SettingsSearchField from "./SettingsSearchField.svelte";

  interface Props {
    variant: "members" | "apiKeys";
    capped?: boolean;
    initialFilter?: string;
    width?: string;
  }

  const {
    variant,
    capped = false,
    initialFilter = "all",
    width = "max-w-[704px]",
  }: Props = $props();

  const CAPPED = "99+";

  let query = $state("");
  let selected = $state(untrack(() => initialFilter));
  let access = $state("any");

  const MEMBER_LABELS: Record<string, string> = {
    all: m.common_labels_all(),
    admins: m.settings_workspace_members_filter_admins(),
    members: m.common_labels_members(),
    pending: m.settings_workspace_members_filter_pending(),
  };
  const STATUS_LABELS: Record<string, string> = {
    active: m.settings_user_api_keys_filter_active(),
    expired: m.common_status_expired(),
    revoked: m.common_status_revoked(),
    all: m.common_labels_all(),
  };
  const ACCESS_LABELS: Record<string, string> = {
    any: m.settings_user_api_keys_filter_any_access(),
    read: m.common_labels_read_only(),
    readWrite: m.common_labels_read_and_write(),
  };

  const option = (labels: Record<string, string>, value: string, badge?: string) => ({
    value,
    label: labels[value] ?? value,
    count: badge,
    onselect: () => {
      selected = value;
    },
  });

  const accessOption = (value: string, badge?: string) => ({
    value,
    label: ACCESS_LABELS[value] ?? value,
    count: badge,
    onselect: () => {
      access = value;
    },
  });

  const memberGroups = $derived<ReadonlyArray<SettingsFilterGroup>>([
    {
      id: "members",
      value: selected,
      options: [
        option(MEMBER_LABELS, "all", capped ? CAPPED : "24"),
        option(MEMBER_LABELS, "admins", "3"),
        option(MEMBER_LABELS, "members", capped ? CAPPED : "21"),
        option(MEMBER_LABELS, "pending", "2"),
      ],
    },
  ]);
  const apiKeyGroups = $derived<ReadonlyArray<SettingsFilterGroup>>([
    {
      id: "status",
      heading: m.settings_user_api_keys_filter_status(),
      value: selected,
      options: [
        option(STATUS_LABELS, "active", "4"),
        option(STATUS_LABELS, "expired", "1"),
        option(STATUS_LABELS, "revoked", "1"),
        option(STATUS_LABELS, "all", "6"),
      ],
    },
    {
      id: "access",
      heading: m.common_labels_access(),
      value: access,
      options: [
        accessOption("any", "6"),
        accessOption("read", "3"),
        accessOption("readWrite", "3"),
      ],
    },
  ]);
  const count = $derived.by(() => {
    if (variant === "apiKeys") return m.settings_user_api_keys_count({ count: 4 });
    if (capped) return m.settings_workspace_members_count_capped({ count: 99 });

    return m.settings_workspace_members_count({ count: 24 });
  });
  const label = $derived(
    (variant === "apiKeys" ? STATUS_LABELS[selected] : MEMBER_LABELS[selected]) ?? selected,
  );
  const active = $derived(
    variant === "apiKeys" ? selected !== "active" || access !== "any" : selected !== "all",
  );
</script>

<Tooltip.Provider>
  <main class="min-h-screen bg-background px-4 py-10 text-foreground sm:px-10">
    <div class="mx-auto w-full {width}">
      <SettingsListToolbar {count}>
        {#snippet filter()}
          <SettingsFilterMenu
            {label}
            menuLabel={m.settings_workspace_members_filter_label()}
            {active}
            groups={variant === "apiKeys" ? apiKeyGroups : memberGroups}
          />
        {/snippet}
        {#snippet search()}
          <SettingsSearchField
            bind:value={query}
            placeholder={variant === "apiKeys"
              ? m.settings_user_api_keys_search_placeholder()
              : m.settings_workspace_members_search_placeholder()}
          />
        {/snippet}
      </SettingsListToolbar>
    </div>
  </main>
</Tooltip.Provider>
