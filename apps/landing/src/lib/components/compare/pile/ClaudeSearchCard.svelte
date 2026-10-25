<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import ClaudeGlyph from "$lib/components/replica/base/ClaudeGlyph.svelte";
  import { COMPARE_CONTRAST } from "$lib/copy/compare";
  import PileCard from "./PileCard.svelte";

  interface Props {
    index: number;
  }

  const { index }: Props = $props();

  const { claude } = COMPARE_CONTRAST.slack;
</script>

<PileCard item="claude" {index}>
  <div class="flex items-center gap-2 px-3 pt-2.5 text-[13px]">
    <ClaudeGlyph class="size-3.5 text-[#d97757]" />
    <span class="font-semibold">{claude.name}</span>
  </div>
  <div class="flex justify-end px-3 pt-2">
    <p class="max-w-[85%] rounded-2xl bg-muted px-3 py-1.5 text-[13px] leading-[1.4]">
      {claude.question}
    </p>
  </div>
  <div class="px-3 pb-3 pt-2">
    <ul class="grid gap-1">
      {#each claude.searches as search (search.query)}
        <li
          class="flex min-w-0 items-start gap-1.5 text-[12px] leading-[1.4] text-muted-foreground"
        >
          <Icon id="search" size={12} class="mt-0.5 shrink-0" />
          <p class="min-w-0">
            {claude.searched}
            “{search.query}”
            <span class="text-muted-foreground/70">· {search.results}</span>
          </p>
        </li>
      {/each}
    </ul>
    <p class="mt-2 text-[13px] leading-[1.5] text-foreground/90">{claude.answer}</p>
  </div>
</PileCard>
