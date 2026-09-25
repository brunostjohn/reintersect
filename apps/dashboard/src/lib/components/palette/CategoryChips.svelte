<script lang="ts">
  import type { SearchCategory, SearchCategoryDefinition } from "$lib/search/types";
  import { m } from "@reintersect/copy/messages";
  import { crossfade, fade } from "svelte/transition";
  import { useAgentNoun } from "$lib/preferences";
  import FilterChip from "./FilterChip.svelte";

  interface Props {
    categories: readonly SearchCategoryDefinition[];
    selected: SearchCategory;
    onSelect: (category: SearchCategory) => void;
  }

  const { categories, selected, onSelect }: Props = $props();

  const agentNoun = useAgentNoun();

  const [send, receive] = crossfade({
    fallback: (node) => fade(node, { duration: 100 }),
    duration: 200,
  });
</script>

<div
  role="radiogroup"
  aria-label={m.palette_category_label()}
  class="flex w-full shrink-0 items-center gap-1 overflow-x-auto border-b border-card-foreground/10 px-3 py-1.5 [scrollbar-width:none]"
>
  {#each categories as category (category.id)}
    <FilterChip
      pressed={selected === category.id}
      onclick={() => onSelect(category.id)}
      {send}
      {receive}
    >
      {category.id === "agentChats" ? agentNoun.titlePlural : category.label}
    </FilterChip>
  {/each}
</div>
