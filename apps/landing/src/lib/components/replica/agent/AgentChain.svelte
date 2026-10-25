<script lang="ts">
  import type { StoryRunActivity } from "$lib/story/types";
  import Icon from "$lib/components/Icon.svelte";
  import AgentStep from "$lib/components/replica/agent/AgentStep.svelte";
  import Shimmer from "$lib/components/replica/base/Shimmer.svelte";
  import { easeOut, growRows } from "$lib/components/replica/machine/motion";
  import { TARGETS } from "$lib/components/replica/targets";

  interface Props {
    activities: readonly StoryRunActivity[];
    reveals: readonly number[];
    open: number;
    settled: boolean;
    elapsedMs: number;
    rowClass: string;
  }

  const { activities, reveals, open, settled, elapsedMs, rowClass }: Props = $props();

  const seconds = $derived(Math.max(0, Math.floor(elapsedMs / 1000)));
  const working = $derived(seconds < 1 ? "Working…" : `Working… (${seconds}s)`);
  const revealOf = (index: number) => reveals[index] ?? 0;
  const lastShown = $derived(
    reveals.reduce((last, reveal, index) => (reveal > 0 ? index : last), -1),
  );
</script>

<div class="w-full pb-2 pt-4">
  <div class={rowClass}>
    <span
      class="flex max-w-full items-start gap-1.5 self-start text-start text-sm tabular-nums text-muted-foreground"
      data-demo={TARGETS.agentChain}
    >
      <span class="grid min-w-0 text-pretty">
        {#if settled}
          Worked for {seconds}s.
        {:else if open > 0}
          {working}
        {:else}
          <Shimmer text={working} {elapsedMs} />
        {/if}
      </span>
      <Icon
        id="chevron-down"
        size={16}
        class="mt-0.5 size-4 shrink-0"
        style={`transform: rotate(${easeOut(open) * 180}deg)`}
      />
    </span>

    {#if open > 0}
      <div class="grid" style:grid-template-rows={growRows(open)}>
        <div class="min-h-0 overflow-hidden" style:opacity={easeOut(open)}>
          <div class="pt-3">
            {#each activities as activity, index (activity.id)}
              <AgentStep
                {activity}
                progress={revealOf(index)}
                rail={revealOf(index + 1)}
                shimmer={!settled && index === lastShown}
                {elapsedMs}
              />
            {/each}
          </div>
        </div>
      </div>
    {/if}
  </div>
</div>
