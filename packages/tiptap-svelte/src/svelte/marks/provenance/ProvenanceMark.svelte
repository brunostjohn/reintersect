<script lang="ts">
  import type { ProvenanceSource } from "@reintersect/tiptap/isomorphic";
  import type { Snippet } from "svelte";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import InteractiveProvenance from "./InteractiveProvenance.svelte";
  import StaticProvenance from "./StaticProvenance.svelte";

  interface Props {
    children: Snippet;
    sources?: readonly ProvenanceSource[] | null;
  }

  const { children, sources }: Props = $props();

  const interactive = useRichContentInteractive();
  const citations = $derived(sources ?? []);
</script>

{#if interactive.current && citations.length > 0}
  <InteractiveProvenance sources={citations}>{@render children()}</InteractiveProvenance>
{:else}
  <StaticProvenance sources={citations}>{@render children()}</StaticProvenance>
{/if}
