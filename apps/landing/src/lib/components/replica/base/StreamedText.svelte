<script lang="ts">
  import type { TextStream } from "$lib/components/replica/types";
  import { streamSettled, streamTokens, tokenOpacity } from "./stream";

  interface Props {
    text: string;
    stream: TextStream;
    start?: number;
    total?: number;
  }

  const { text, stream, start = 0, total = text.length }: Props = $props();

  const tokens = $derived(streamTokens(text));
</script>

{#if streamSettled(stream)}
  {text}
{:else}
  {#each tokens as token (token.offset)}
    {#if token.space}
      {token.text}
    {:else}
      <span style:opacity={tokenOpacity(stream, (start + token.offset) / total)}>{token.text}</span>
    {/if}
  {/each}
{/if}
