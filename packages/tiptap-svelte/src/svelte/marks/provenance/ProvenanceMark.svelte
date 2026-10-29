<script lang="ts">
  import type { ProvenanceSource } from "@reintersect/tiptap/isomorphic";
  import type { Snippet } from "svelte";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import { useCitationDataAdapter } from "./citationAdapter.ts";
  import InteractiveProvenance from "./InteractiveProvenance.svelte";
  import StaticProvenance from "./StaticProvenance.svelte";

  interface Props {
    children: Snippet;
    sources?: readonly ProvenanceSource[] | null;
    editable?: boolean;
  }

  const { children, sources, editable = false }: Props = $props();

  const interactive = useRichContentInteractive();
  const data = useCitationDataAdapter();
  const citations = $derived(sources ?? []);
</script>

{#if data && interactive.current && citations.length > 0}
  <InteractiveProvenance {data} sources={citations} {editable}
    >{@render children()}</InteractiveProvenance
  >
{:else}
  <StaticProvenance sources={citations}>{@render children()}</StaticProvenance>
{/if}
