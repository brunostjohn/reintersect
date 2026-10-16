<script lang="ts">
  import type { Component, Snippet } from "svelte";
  import type { SVGAttributes } from "svelte/elements";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { cn } from "@reintersect/ui";

  interface Props {
    icon?: Component<SVGAttributes<SVGSVGElement>>;
    leading?: Snippet;
    title: string;
    detail: string;
    tone?: "neutral" | "warning";
    href?: string;
    onclick?: (event: MouseEvent) => void;
    muted?: boolean;
    action?: Snippet;
  }

  const {
    icon,
    leading,
    title,
    detail,
    tone = "neutral",
    href,
    onclick,
    muted = false,
    action,
  }: Props = $props();

  const Icon = $derived(icon);
  const dimmed = $derived(muted ? "text-muted-foreground" : "");
</script>

{#snippet body()}
  {#if leading}
    <span class="flex shrink-0" aria-hidden="true">{@render leading()}</span>
  {:else if Icon}
    <Icon class="size-6 shrink-0 {dimmed}" aria-hidden="true" />
  {/if}
  <span class="min-w-0 flex-1">
    <span class="block truncate text-sm font-medium {dimmed}">{title}</span>
    <span
      class={cn(
        "mt-px block truncate text-[13px]",
        tone === "warning" ? "text-warning" : "text-muted-foreground",
      )}
    >
      {detail}
    </span>
  </span>
{/snippet}

{#if href}
  <a
    {href}
    {onclick}
    class="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
  >
    {@render body()}
    <ChevronRight
      class="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
      aria-hidden="true"
    />
  </a>
{:else}
  <div class="flex items-center gap-3 px-4 py-3">
    {@render body()}
    {#if action}
      <div class="shrink-0">{@render action()}</div>
    {/if}
  </div>
{/if}
