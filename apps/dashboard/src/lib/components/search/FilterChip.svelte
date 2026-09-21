<script lang="ts">
  import type { Snippet } from "svelte";
  import type { crossfade } from "svelte/transition";

  interface Props {
    children?: Snippet;
    pressed: boolean;
    onclick: () => void | Promise<void>;
    send: ReturnType<typeof crossfade>[0];
    receive: ReturnType<typeof crossfade>[1];
  }

  const { children, pressed, onclick, send, receive }: Props = $props();
</script>

<button
  type="button"
  aria-pressed={pressed}
  {onclick}
  onkeydown={(event) => {
    if (event.key === "Enter") event.stopPropagation();
  }}
  class="relative flex h-fit items-center gap-2 rounded-md px-2 py-1 text-muted-foreground transition-all"
  class:hover:text-primary={!pressed}
  class:text-primary={pressed}
>
  {#if pressed}
    <div
      class="absolute inset-0 z-0 rounded-md bg-accent"
      aria-hidden="true"
      in:receive={{ key: "filter" }}
      out:send={{ key: "filter" }}
    ></div>
  {/if}
  <p class="z-10 text-sm transition-all">{@render children?.()}</p>
</button>
