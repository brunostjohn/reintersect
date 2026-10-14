<script lang="ts">
  import type { RiverDigest } from "./labScenarioFixtures";
  import Gavel from "@lucide/svelte/icons/gavel";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    digest: RiverDigest;
  }

  const { digest }: Props = $props();
</script>

<button
  type="button"
  class="flex h-9 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-start text-[13px] text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
>
  <span class="w-4 shrink-0 text-center text-[13px] leading-none" aria-hidden="true">
    {digest.circle.emoji}
  </span>
  <span class="shrink-0 font-medium text-foreground/80">{digest.circle.name}</span>
  <span class="min-w-0 truncate tabular-nums">
    {m.notifications_lab_river_moved({ count: digest.moved })}
  </span>
  {#if digest.decided > 0}
    <span class="flex shrink-0 items-center gap-1 tabular-nums">
      <Gavel class="size-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
      {m.notifications_lab_river_decided({ count: digest.decided })}
    </span>
  {/if}
</button>
