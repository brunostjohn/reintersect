<script lang="ts">
  import Bot from "@lucide/svelte/icons/bot";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    nouns: string;
    runs: number;
    changes: number;
  }

  const { nouns, runs, changes }: Props = $props();
</script>

<button
  type="button"
  class="flex h-9 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-start text-[13px] text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
>
  <Bot class="size-4 shrink-0 text-foreground/80" aria-hidden="true" />
  <span class="shrink-0 font-medium text-foreground/80">
    {m.notifications_lab_river_agents_label({ nouns })}
  </span>
  <span class="min-w-0 truncate tabular-nums"
    >{m.notifications_lab_river_runs({ count: runs })}</span
  >
  {#if changes > 0}
    <span class="shrink-0 tabular-nums">
      {m.notifications_lab_river_runs_changes({ count: changes })}
    </span>
  {/if}
</button>
