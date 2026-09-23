<script lang="ts">
  import type { SnippetToken } from "$lib/search/types";

  interface Props {
    tokens: readonly SnippetToken[];
  }

  const { tokens }: Props = $props();
</script>

{#each tokens as token, index (index)}
  {#if token.highlighted}
    <mark class="bg-transparent font-medium text-foreground">{token.text}</mark>
  {:else}
    {token.text}
  {/if}
{/each}
