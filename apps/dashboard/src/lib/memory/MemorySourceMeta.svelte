<script lang="ts">
  import { cn } from "@reintersect/ui/utils";
  import { memorySourceIcon } from "./callSource";

  interface Props {
    kind: "call" | "conversation" | "decision" | "other";
    label: string;
    href?: string | null;
    class?: string;
  }

  const { kind, label, href = null, class: className }: Props = $props();

  const Glyph = $derived(memorySourceIcon(kind));
</script>

{#snippet content()}
  <Glyph class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
  <span class="min-w-0 truncate text-[11px] text-muted-foreground group-hover:text-foreground">
    {label}
  </span>
{/snippet}

{#if href}
  <a
    {href}
    class={cn(
      "group inline-flex min-w-0 max-w-full items-center gap-1 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
      className,
    )}
  >
    {@render content()}
  </a>
{:else}
  <span class={cn("inline-flex min-w-0 max-w-full items-center gap-1", className)}>
    {@render content()}
  </span>
{/if}
