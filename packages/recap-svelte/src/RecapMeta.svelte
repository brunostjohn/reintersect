<script lang="ts">
  import type { Snippet } from "svelte";
  import type { RecapMetaPart } from "./types";
  import { cn } from "@reintersect/ui/utils";
  import { Array } from "effect";
  import RecapCites from "./RecapCites.svelte";
  import { RECAP_META } from "./recapRow";

  interface Props {
    parts?: readonly (RecapMetaPart | null)[];
    cites?: readonly number[];
    times: ReadonlyMap<number, number>;
    onCite?: (seq: number) => void;
    lead?: Snippet;
    class?: string;
  }

  const { parts = [], cites = [], times, onCite, lead, class: className }: Props = $props();

  const shown = $derived(Array.filter(parts, (part) => part !== null));
  const timed = $derived(onCite !== undefined && Array.some(cites, (seq) => times.has(seq)));
</script>

{#snippet dot()}
  <span aria-hidden="true">·</span>
{/snippet}

{#if lead || shown.length > 0 || timed}
  <div class={cn(RECAP_META, className)}>
    {@render lead?.()}
    {#each shown as { label, icon: Icon }, index (index)}
      {#if lead || index > 0}
        {@render dot()}
      {/if}
      <span class="inline-flex min-w-0 items-center gap-1 [overflow-wrap:anywhere]">
        {#if Icon}
          <Icon class="size-3 shrink-0" aria-hidden="true" />
        {/if}
        <span>{label}</span>
      </span>
    {/each}
    {#if onCite !== undefined && timed}
      {#if lead || shown.length > 0}
        {@render dot()}
      {/if}
      <span class="-mx-1.5 inline-flex shrink-0">
        <RecapCites {cites} {times} {onCite} variant="meta" />
      </span>
    {/if}
  </div>
{/if}
