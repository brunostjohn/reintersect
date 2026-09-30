<script lang="ts">
  import { Array } from "effect";
  import RecapCites from "./RecapCites.svelte";

  const LAST_WORD = /\S+$/u;

  interface Props {
    text: string;
    cites: readonly number[];
    times: ReadonlyMap<number, number>;
    onCite?: (seq: number) => void;
  }

  const { text, cites, times, onCite }: Props = $props();

  const trimmed = $derived(text.trimEnd());
  const split = $derived(Math.max(0, trimmed.search(LAST_WORD)));
  const timed = $derived(Array.some(cites, (seq) => times.has(seq)));
</script>

<!-- biome-ignore format: the last word and the time chips must stay in one unbreakable run with no whitespace between them -->{#if onCite !== undefined && timed}{trimmed.slice(0, split)}<span class="whitespace-nowrap">{trimmed.slice(split)}<span data-recap-text-skip><RecapCites {cites} {times} {onCite} /></span></span>{:else}{text}{/if}
