<script lang="ts">
  import SlackGlyph from "$lib/components/replica/base/SlackGlyph.svelte";
  import { COMPARE_CONTRAST } from "$lib/copy/compare";
  import PileCard from "./PileCard.svelte";

  interface Props {
    index: number;
  }

  const { index }: Props = $props();

  const { reminder } = COMPARE_CONTRAST.slack;
</script>

<PileCard item="reminder" {index}>
  <div class="flex gap-2.5 px-3 py-2.5">
    <span class="flex size-8 shrink-0 items-center justify-center rounded-md bg-[#2b1a2e]">
      <SlackGlyph class="size-4" />
    </span>
    <div class="min-w-0">
      <div class="flex items-center gap-2">
        <p class="text-sm font-semibold leading-5">{reminder.name}</p>
        <p class="text-xs leading-none text-muted-foreground">{reminder.time}</p>
      </div>
      <p class="text-[13px] leading-[1.45]">{reminder.text}</p>
      <div class="mt-2 flex flex-wrap gap-1.5">
        {#each reminder.actions as action (action)}
          <span class="rounded-md border border-border px-2 py-0.5 text-[12px] font-semibold">
            {action}
          </span>
        {/each}
      </div>
    </div>
  </div>
</PileCard>
