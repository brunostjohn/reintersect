<script lang="ts">
  import type { AgentConversationFilter } from "@reintersect/zero";
  import CheckIcon from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import ListFilter from "@lucide/svelte/icons/list-filter";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu } from "@reintersect/ui";
  import { useFilterCounts } from "./filterCounts.svelte";

  type FilterOption = AgentConversationFilter | "all";

  interface Props {
    filter: AgentConversationFilter | null;
    onfilter: (filter: AgentConversationFilter | null) => void;
  }

  const { filter, onfilter }: Props = $props();

  const OPTIONS: ReadonlyArray<FilterOption> = [
    "all",
    "running",
    "failed",
    "sharedWithMe",
    "sharedByMe",
    "archived",
  ];

  const LABELS: Record<FilterOption, () => string> = {
    all: m.common_labels_all,
    running: m.common_status_running,
    failed: m.common_status_failed,
    sharedWithMe: m.agents_filters_shared_with_me,
    sharedByMe: m.agents_filters_shared_by_me,
    archived: m.agents_filters_archived,
  };

  const counts = useFilterCounts();

  const selected = $derived<FilterOption>(filter ?? "all");
  const selectedLabel = $derived(LABELS[selected]());

  const countFor = (option: FilterOption) => {
    if (option === "all" || option === "archived") return undefined;

    return counts[option];
  };
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          aria-label={m.agents_all_filter_trigger({ filter: selectedLabel })}
          class={cn(
            "h-8 shrink-0 gap-1.5 rounded-md border border-border/70 px-2.5 text-[13px] font-medium hover:border-border [@media(pointer:coarse)]:h-9",
            filter === null ? "text-foreground/80" : "bg-muted text-foreground",
          )}
          data-agent-filter={selected}
        >
          <ListFilter class="size-3.5 text-muted-foreground" aria-hidden="true" />
          <span class="max-w-[9rem] truncate">{selectedLabel}</span>
          <ChevronDown class="size-3.5 text-muted-foreground" aria-hidden="true" />
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.agents_filters_label()}
    dropdownAlign="end"
    dropdownSideOffset={6}
    dropdownClass="min-w-52"
  >
    <DropdownContextMenu.RadioGroup value={selected}>
      {#each OPTIONS as option (option)}
        {@const count = countFor(option)}
        <DropdownContextMenu.RadioItem
          value={option}
          class="gap-2"
          onSelect={() => onfilter(option === "all" ? null : option)}
        >
          {#snippet children({ checked })}
            <span class="min-w-0 flex-1">{LABELS[option]()}</span>
            {#if count}
              <span class="text-muted-foreground tabular-nums">{count}</span>
            {/if}
            <CheckIcon class={cn("size-4 shrink-0", !checked && "text-transparent")} />
          {/snippet}
        </DropdownContextMenu.RadioItem>
      {/each}
    </DropdownContextMenu.RadioGroup>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
