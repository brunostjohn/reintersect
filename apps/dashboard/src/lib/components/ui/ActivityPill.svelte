<script lang="ts">
  import type { Snippet } from "svelte";
  import ArrowDown from "@lucide/svelte/icons/arrow-down";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    children: Snippet;
    direction: "above" | "below";
    label: string;
    onclick: () => void;
    busy?: boolean;
    inline?: boolean;
    dot?: boolean;
  }

  const {
    children,
    direction,
    label,
    onclick,
    busy = false,
    inline = false,
    dot = true,
  }: Props = $props();
</script>

<button
  type="button"
  class={cn(
    "pointer-events-auto relative inline-flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-full text-xs transition-[background-color,border-color] duration-150 before:absolute before:-inset-y-2 before:inset-x-0 [-webkit-tap-highlight-color:transparent] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-wait motion-reduce:transition-none",
    inline
      ? "bg-brand-600/[0.18] px-2.5 font-normal text-brand-700 dark:text-muted-foreground [@media(hover:hover)]:hover:bg-brand-600/30 active:bg-brand-600/30"
      : "pl-2.5 pr-3 font-medium text-muted-foreground [@media(hover:hover)]:hover:bg-muted active:bg-muted",
  )}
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
  {#if dot}
    <span
      class={cn("size-1.5 shrink-0 rounded-full bg-brand-600", inline && "dark:bg-brand-400")}
      aria-hidden="true"
    ></span>
  {/if}
  <span
    class={cn("tabular-nums", inline && "translate-x-px -translate-y-px @md:translate-x-0 @md:translate-y-0")}
    >{@render children()}</span
  >
  {#if busy}
    <LoaderCircle
      class="size-3 shrink-0 animate-spin motion-reduce:animate-none"
      aria-hidden="true"
    />
  {:else if direction === "above"}
    <ArrowUp class="size-3 shrink-0" strokeWidth={2.25} aria-hidden="true" />
  {:else}
    <ArrowDown class="size-3 shrink-0" strokeWidth={2.25} aria-hidden="true" />
  {/if}
</button>
