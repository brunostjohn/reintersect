<script lang="ts">
  import type { SlashMenuFilter } from "./segments";
  import { cn } from "@reintersect/ui";
  import { SLASH_MENU_FILTER_LABELS } from "./segments";

  interface Props {
    filters: ReadonlyArray<SlashMenuFilter>;
    active: SlashMenuFilter;
    onselect: (filter: SlashMenuFilter) => void;
  }

  const { filters, active, onselect }: Props = $props();
</script>

<div class="flex shrink-0 items-center gap-1 px-1 pt-1 pb-1.5" data-slash-filters="">
  {#each filters as filter (filter)}
    <button
      type="button"
      role="menuitemradio"
      tabindex="-1"
      aria-checked={filter === active}
      data-slash-filter={filter}
      class={cn("flex h-6 items-center rounded-md px-2 text-[0.7rem] font-medium leading-none transition-[background-color,color]", filter === active ? "bg-muted/70 text-primary" : "text-muted-foreground hover:bg-muted/40 hover:text-primary")}
      onmousedown={(event) => event.preventDefault()}
      onclick={() => onselect(filter)}
    >
      {SLASH_MENU_FILTER_LABELS[filter]()}
    </button>
  {/each}
</div>
