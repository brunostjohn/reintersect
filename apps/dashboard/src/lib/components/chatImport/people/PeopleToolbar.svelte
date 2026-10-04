<script lang="ts">
  import type { PeopleToolbarFilter, PeopleToolbarModel } from "./types";
  import Search from "@lucide/svelte/icons/search";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Checkbox, Input, ToggleGroup } from "@reintersect/ui";
  import { PEOPLE_FILTER_OPTIONS } from "./peopleCopy";

  interface Props {
    draft: PeopleToolbarModel;
    filters?: readonly PeopleToolbarFilter[];
    selectAllLabel?: string;
  }

  const {
    draft,
    filters = PEOPLE_FILTER_OPTIONS,
    selectAllLabel = m.chat_import_people_select_all(),
  }: Props = $props();
</script>

<div
  class="flex flex-col gap-2 border-b border-border/70 p-2 sm:flex-row sm:items-center sm:gap-3 sm:p-3"
>
  <div class="flex min-w-0 flex-1 items-center gap-3">
    <span class="flex shrink-0 pl-1">
      <Checkbox
        checked={draft.allVisibleSelected}
        indeterminate={draft.someVisibleSelected && !draft.allVisibleSelected}
        disabled={draft.selectableVisibleCount === 0}
        onCheckedChange={draft.toggleAllVisible}
        aria-label={selectAllLabel}
      />
    </span>

    <div class="relative min-w-0 flex-1">
      <Search
        class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="search"
        bind:value={draft.search}
        placeholder={m.chat_import_people_search()}
        aria-label={m.chat_import_people_search()}
        class="h-8 rounded-md px-8 text-[13px] md:text-[13px] [&::-webkit-search-cancel-button]:appearance-none"
      />
      {#if draft.search.length > 0}
        <button
          type="button"
          class="absolute right-1 top-1/2 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={m.chat_import_search_clear()}
          onclick={() => (draft.search = "")}
        >
          <X class="size-3.5" aria-hidden="true" />
        </button>
      {/if}
    </div>
  </div>

  {#if filters.length > 0}
    <div class="-mx-1 -my-1 overflow-x-auto px-1 py-1">
      <ToggleGroup.Root
        type="single"
        variant="outline"
        size="sm"
        value={draft.filter}
        onValueChange={draft.setFilter}
        aria-label={m.chat_import_people_filter_label()}
        class="flex w-max gap-1"
      >
        {#each filters as filter (filter.value)}
          <ToggleGroup.Item
            value={filter.value}
            data-filter={filter.value}
            class="h-8 rounded-md px-2.5 text-[13px] data-[state=on]:bg-muted"
          >
            {#if filter.count === undefined}
              {filter.label}
            {:else}
              <span>
                {filter.label}
                <span class="text-muted-foreground tabular-nums">{filter.count}</span>
              </span>
            {/if}
          </ToggleGroup.Item>
        {/each}
      </ToggleGroup.Root>
    </div>
  {/if}
</div>
