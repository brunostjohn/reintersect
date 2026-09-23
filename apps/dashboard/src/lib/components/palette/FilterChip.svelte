<script lang="ts">
  import type { Snippet } from "svelte";
  import type { crossfade } from "svelte/transition";

  interface Props {
    children?: Snippet;
    pressed: boolean;
    onclick: () => void;
    send: ReturnType<typeof crossfade>[0];
    receive: ReturnType<typeof crossfade>[1];
  }

  const { children, pressed, onclick, send, receive }: Props = $props();
</script>

<button
  type="button"
  role="radio"
  aria-checked={pressed}
  tabindex={-1}
  {onclick}
  onmousedown={(event) => event.preventDefault()}
  onkeydown={(event) => {
    if (event.key === "Enter") event.stopPropagation();
  }}
  class="relative flex h-8 shrink-0 items-center rounded-md px-2.5 text-sm outline-none transition-colors"
  class:text-muted-foreground={!pressed}
  class:hover:text-foreground={!pressed}
  class:text-primary={pressed}
>
  {#if pressed}
    <span
      class="absolute inset-0 rounded-md bg-muted/50"
      aria-hidden="true"
      in:receive={{ key: "filter" }}
      out:send={{ key: "filter" }}
    ></span>
  {/if}
  <span class="relative">{@render children?.()}</span>
</button>
