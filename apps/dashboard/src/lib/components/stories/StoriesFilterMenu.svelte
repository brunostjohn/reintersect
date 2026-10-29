<script lang="ts">
  import type { StoryListView } from "@reintersect/zero";
  import CheckIcon from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import ListFilter from "@lucide/svelte/icons/list-filter";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, DropdownContextMenu } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { withStoriesFilter } from "./storiesPage";

  interface Props {
    filter: StoryListView;
  }

  const OPTIONS: ReadonlyArray<StoryListView> = ["live", "dismissed"];

  const { filter }: Props = $props();

  const selectedLabel = $derived(m.stories_filter_option({ filter }));

  const choose = (option: StoryListView) => {
    void goto(withStoriesFilter(page.url, option), {
      replaceState: true,
      noScroll: true,
      keepFocus: true,
    });
  };
</script>

<DropdownContextMenu.Root>
  <DropdownContextMenu.Area>
    <DropdownContextMenu.Button>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="ghost"
          aria-label={m.stories_filter_trigger({ filter: selectedLabel })}
          class={cn(
            "h-8 shrink-0 gap-1.5 rounded-md border border-border/70 px-2.5 text-[13px] font-medium hover:border-border [@media(pointer:coarse)]:h-9",
            filter === "dismissed" ? "bg-muted text-foreground" : "text-foreground/80",
          )}
          data-stories-filter={filter}
        >
          <ListFilter class="size-3.5 text-muted-foreground" aria-hidden="true" />
          <span class="max-w-[9rem] truncate">{selectedLabel}</span>
          <ChevronDown class="size-3.5 text-muted-foreground" aria-hidden="true" />
        </Button>
      {/snippet}
    </DropdownContextMenu.Button>
  </DropdownContextMenu.Area>

  <DropdownContextMenu.Content
    mobileAccessibleLabel={m.stories_filter_label()}
    dropdownAlign="end"
    dropdownSideOffset={6}
    dropdownClass="min-w-44"
  >
    <DropdownContextMenu.RadioGroup value={filter}>
      {#each OPTIONS as option (option)}
        <DropdownContextMenu.RadioItem value={option} class="gap-2" onSelect={() => choose(option)}>
          {#snippet children({ checked })}
            <span class="min-w-0 flex-1">{m.stories_filter_option({ filter: option })}</span>
            <CheckIcon class={cn("size-4 shrink-0", !checked && "text-transparent")} />
          {/snippet}
        </DropdownContextMenu.RadioItem>
      {/each}
    </DropdownContextMenu.RadioGroup>
  </DropdownContextMenu.Content>
</DropdownContextMenu.Root>
