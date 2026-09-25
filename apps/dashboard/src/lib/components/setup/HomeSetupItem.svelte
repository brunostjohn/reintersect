<script lang="ts">
  import type { SetupItem, SetupItemId } from "./items";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import { labelSegments } from "./items";
  import { SETUP_PART_BY_ID } from "./parts";
  import { SETUP_ITEM_ICONS } from "./stepVisuals";

  interface Props {
    item: SetupItem;
    variant: "chip" | "row";
    onSelect: (item: SetupItem) => void;
    onSkip: (id: SetupItemId) => void;
  }

  const { item, variant, onSelect, onSkip }: Props = $props();

  const Icon = $derived(SETUP_ITEM_ICONS[item.id]);
  const ink = $derived(SETUP_PART_BY_ID[item.part].ink);
  const segments = $derived(labelSegments(item));
</script>

<li class={cn("group/setup-item relative", variant === "chip" && "inline-flex shrink-0")}>
  <a
    href={item.href}
    class={cn(
      "transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
      variant === "chip" &&
        "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border border-border/70 px-2.5 pr-7 text-[13px] font-medium",
      variant === "row" && "flex h-9 items-center gap-2.5 rounded-md pr-14 text-sm",
    )}
    title={item.hint}
    data-setup-item={item.id}
    onclick={() => onSelect(item)}
  >
    {#if variant === "row"}
      <span class="flex size-6 shrink-0 items-center justify-center">
        <Icon class={cn("size-4", ink)} aria-hidden="true" />
      </span>
    {:else}
      <Icon class={cn("size-3.5 shrink-0", ink)} aria-hidden="true" />
    {/if}
    <span class={cn(variant === "row" && "min-w-0 flex-1 truncate")}>
      {segments.before}
      {#if segments.emoji}
        <span aria-hidden="true">{segments.emoji}&nbsp;</span>{segments.name}
      {/if}
    </span>
    {#if variant === "row"}
      <span class="flex size-6 shrink-0 items-center justify-center">
        <ChevronRight class="size-4 text-muted-foreground/60" aria-hidden="true" />
      </span>
    {/if}
  </a>
  <button
    type="button"
    class={cn(
      "absolute top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover/setup-item:opacity-100 max-md:opacity-100",
      variant === "chip" ? "right-1" : "right-7",
    )}
    aria-label={m.sidebar_setup_skip_item({ label: item.label })}
    data-setup-skip={item.id}
    onclick={() => onSkip(item.id)}
  >
    <X class="size-3.5" aria-hidden="true" />
  </button>
</li>
