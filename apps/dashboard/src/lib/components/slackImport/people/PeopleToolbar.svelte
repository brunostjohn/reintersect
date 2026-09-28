<script lang="ts">
  import type { PeopleDraft, PeopleFilter } from "./peopleDraft.svelte";
  import Search from "@lucide/svelte/icons/search";
  import { m } from "@reintersect/copy/messages";
  import { Checkbox, Input, ToggleGroup } from "@reintersect/ui";
  import { PEOPLE_FILTERS } from "./peopleDraft.svelte";

  interface Props {
    draft: PeopleDraft;
  }

  const { draft }: Props = $props();

  const FILTER_LABELS: Record<PeopleFilter, string> = {
    all: m.common_labels_all(),
    invite: m.slack_import_people_filter_invite(),
    here: m.slack_import_people_filter_here(),
    guests: m.slack_import_people_filter_guests(),
  };
</script>

<div
  class="flex flex-col gap-2 border-b border-border/70 p-2 sm:flex-row sm:items-center sm:gap-3 sm:p-3"
>
  <div class="flex min-w-0 flex-1 items-center gap-3">
    {#if draft.selectableVisibleCount > 0}
      <span class="flex shrink-0 pl-1">
        <Checkbox
          checked={draft.allVisibleSelected}
          indeterminate={draft.someVisibleSelected && !draft.allVisibleSelected}
          onCheckedChange={draft.toggleAllVisible}
          aria-label={m.slack_import_people_select_all()}
        />
      </span>
    {/if}

    <div class="relative min-w-0 flex-1">
      <Search
        class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="search"
        bind:value={draft.search}
        placeholder={m.slack_import_people_search()}
        aria-label={m.slack_import_people_search()}
        class="h-8 rounded-md pl-8 text-[13px] md:text-[13px]"
      />
    </div>
  </div>

  <div class="-mx-1 overflow-x-auto px-1">
    <ToggleGroup.Root
      type="single"
      variant="outline"
      size="sm"
      value={draft.filter}
      onValueChange={draft.setFilter}
      aria-label={m.slack_import_people_filter_label()}
      class="flex w-max gap-1"
    >
      {#each PEOPLE_FILTERS as filter (filter)}
        <ToggleGroup.Item
          value={filter}
          class="h-8 rounded-md px-2.5 text-[13px] data-[state=on]:bg-muted"
        >
          {FILTER_LABELS[filter]}
        </ToggleGroup.Item>
      {/each}
    </ToggleGroup.Root>
  </div>
</div>
