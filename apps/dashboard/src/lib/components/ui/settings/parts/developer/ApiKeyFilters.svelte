<script lang="ts">
  import type { ApiKeyAccess } from "@reintersect/effect/schema";
  import type { ApiKeyFilterOptions, ApiKeyStatus } from "./types";
  import ListFilter from "@lucide/svelte/icons/list-filter";
  import { m } from "@reintersect/copy/messages";
  import { Button, DropdownContextMenu } from "@reintersect/ui";

  interface Props {
    selectedAccess: ApiKeyAccess[];
    selectedStatuses: ApiKeyStatus[];
    updateFilter: (options: ApiKeyFilterOptions) => void;
    clearFilters: () => void;
  }

  const { selectedAccess, selectedStatuses, updateFilter, clearFilters }: Props = $props();

  const ACCESS_FILTERS = ["read", "readWrite"] as const;
  const STATUS_FILTERS = ["Active", "Expired", "Revoked"] as const;
  const activeFilterCount = $derived(selectedAccess.length + selectedStatuses.length);
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.ContextOnly>
    <DropdownContextMenu.Button>
      {#snippet child({ props: _props })}
        {@render filterTrigger(_props)}
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.ContextOnly>
  <DropdownContextMenu.Content
    dropdownAlign="end"
    class="w-52"
    mobileAccessibleLabel={m.settings_user_api_keys_filter_label()}
  >
    <DropdownContextMenu.Group>
      <DropdownContextMenu.GroupHeading
        >{m.common_labels_access()}</DropdownContextMenu.GroupHeading
      >
      {#each ACCESS_FILTERS as access (access)}
        <DropdownContextMenu.CheckboxItem
          checked={selectedAccess.includes(access)}
          onCheckedChange={(checked) => updateFilter({ columnId: "access", value: access, checked })}
        >
          {access === "readWrite"
                ? m.common_labels_read_and_write()
                : m.common_labels_read_only()}
        </DropdownContextMenu.CheckboxItem>
      {/each}
    </DropdownContextMenu.Group>
    <DropdownContextMenu.Separator />
    <DropdownContextMenu.Group>
      <DropdownContextMenu.GroupHeading
        >{m.settings_user_api_keys_column_status()}</DropdownContextMenu.GroupHeading
      >
      {#each STATUS_FILTERS as status (status)}
        <DropdownContextMenu.CheckboxItem
          checked={selectedStatuses.includes(status)}
          onCheckedChange={(checked) => updateFilter({ columnId: "status", value: status, checked })}
        >
          {m.settings_user_api_keys_status({ status })}
        </DropdownContextMenu.CheckboxItem>
      {/each}
    </DropdownContextMenu.Group>
    {#if activeFilterCount > 0}
      <DropdownContextMenu.Separator />
      <DropdownContextMenu.Item onSelect={clearFilters}
        >{m.settings_user_api_keys_clear_filters()}</DropdownContextMenu.Item
      >
    {/if}
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>

{#snippet filterTrigger(_props: Record<string, unknown>)}
  <Button
    {..._props}
    variant="outline"
    size="sm"
    class="min-h-11 @4xl/api-keys:min-h-9"
    aria-label={m.settings_user_api_keys_filter_label()}
  >
    <ListFilter class="size-4" />
    {m.settings_user_api_keys_filter()}
    {#if activeFilterCount > 0}
      <span class="rounded-sm bg-muted px-1.5 text-xs tabular-nums"> {activeFilterCount} </span>
    {/if}
  </Button>
{/snippet}
