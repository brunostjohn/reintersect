<script lang="ts">
  import type { SnippetToken } from "$lib/search/types";
  import { withoutTranscriptMarkers } from "$lib/search/snippet";

  interface Props {
    tokens: readonly SnippetToken[];
  }

  const { tokens }: Props = $props();

  const shown = $derived(withoutTranscriptMarkers(tokens));
</script>

{#each shown as token, index (index)}
  {#if token.highlighted}
    <mark class="bg-transparent font-medium text-foreground">{token.text}</mark>
  {:else}
    {token.text}
  {/if}
{/each}
