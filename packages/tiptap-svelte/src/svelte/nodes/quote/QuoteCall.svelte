<script lang="ts">
  import type { QuoteCallSource } from "@reintersect/tiptap/isomorphic";
  import type { QuoteChromeProps } from "./types";
  import QuoteCallFrame from "./QuoteCallFrame.svelte";
  import QuoteCallLinked from "./QuoteCallLinked.svelte";

  interface Props extends QuoteChromeProps {
    source: QuoteCallSource;
    linked: boolean;
  }

  const { source, linked, ...chrome }: Props = $props();
</script>

{#if linked}
  <QuoteCallLinked {source} {...chrome} />
{:else}
  <QuoteCallFrame {source} {...chrome} />
{/if}
