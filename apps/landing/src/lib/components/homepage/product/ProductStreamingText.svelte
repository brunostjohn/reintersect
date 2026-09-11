<script lang="ts">
  import {
    messageStreamDuration,
    messageStreamOpacity,
    messageStreamTokens,
  } from "./message-stream";

  interface Props {
    text: string;
    elapsedMs: number;
  }

  const { text, elapsedMs: elapsed }: Props = $props();

  const tokens = $derived(messageStreamTokens(text));
  const elapsedMs = $derived(Math.max(0, Math.min(messageStreamDuration(text), elapsed)));
</script>

<span class="demo-streaming-text">
  {#each tokens as token, index (index)}
    <span
      class="demo-streaming-token"
      class:demo-streaming-word={token.wordIndex !== null}
      style:opacity={token.wordIndex === null
          ? 1
          : messageStreamOpacity(elapsedMs, token.wordIndex)}
      >{token.text}</span
    >
  {/each}
</span>
