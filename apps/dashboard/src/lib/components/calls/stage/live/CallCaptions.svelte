<script lang="ts">
  import type { CallRewindLine } from "$lib/components/calls/types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import MorphName from "$lib/components/calls/recorder/MorphName.svelte";
  import { emerge, sink } from "./liveCard";

  interface Props {
    turn: CallRewindLine | null;
  }

  const { turn }: Props = $props();
</script>

{#if turn}
  <section
    aria-label={m.calls_stage_captions()}
    class="pointer-events-none flex w-full max-w-xl flex-col gap-0.5 rounded-xl border border-card-foreground/15 bg-primary-foreground/90 px-4 pb-2.5 pt-2 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
    in:emerge
    out:sink
  >
    <MorphName name={turn.name} class="text-[12px] font-medium leading-4 text-muted-foreground" />

    <p
      class="flex max-h-12 flex-col justify-end overflow-hidden text-base leading-6 [overflow-wrap:anywhere]"
    >
      <span>
        {#each turn.segments as segment (segment.id)}
          <span class={cn(!segment.final && "text-foreground/70")}>{segment.text}</span>
          {" "}
        {/each}
      </span>
    </p>
  </section>
{/if}
