<script lang="ts">
  import type { Snippet } from "svelte";
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";

  interface Props {
    children: Snippet;
    direction: "above" | "below";
    label: string;
    onclick: () => void;
    busy?: boolean;
    inline?: boolean;
  }

  const { children, direction, label, onclick, busy = false, inline = false }: Props = $props();
</script>

<button
  type="button"
  class="pointer-events-auto relative inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full pl-2.5 pr-3 text-xs font-medium text-muted-foreground transition-[background-color,border-color] duration-150 before:absolute before:-inset-y-2 before:inset-x-0 [@media(hover:hover)]:hover:bg-muted active:bg-muted [-webkit-tap-highlight-color:transparent] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-wait motion-reduce:transition-none"
  class:border={!inline}
  class:border-border={!inline}
  class:bg-popover={!inline}
  class:shadow-sm={!inline}
  class:backdrop-blur-sm={!inline}
  aria-label={label}
  aria-busy={busy}
  disabled={busy}
  {onclick}
>
  <span class="size-1.5 rounded-full bg-brand-600" aria-hidden="true"></span>
  <span class="tabular-nums">{@render children()}</span>
  {#if busy}
    <LoaderCircle
      class="size-3 animate-spin text-muted-foreground motion-reduce:animate-none"
      aria-hidden="true"
    />
  {:else if direction === "above"}
    <ArrowUp class="size-3 text-muted-foreground" strokeWidth={2.25} aria-hidden="true" />
  {:else}
    <ArrowDown class="size-3 text-muted-foreground" strokeWidth={2.25} aria-hidden="true" />
  {/if}
</button>
