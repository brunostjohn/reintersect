<script lang="ts">
  import type { Snippet } from "svelte";
  import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
  import { Collapsible, cn } from "@reintersect/ui";
  import { createCollapsiblePresence } from "./collapsiblePresence.svelte";
  import { getHeightPinContext } from "./heightPin";

  interface Props {
    children: Snippet;
    detail?: Snippet;
    expandable?: boolean;
    isLast?: boolean;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
  }

  let {
    children,
    detail,
    expandable = false,
    isLast = false,
    open,
    onOpenChange,
  }: Props = $props();

  const heightPin = getHeightPinContext();

  const ROW = "grid grid-cols-[1rem_minmax(0,1fr)] items-start gap-x-3 text-sm leading-5";
  const ICON_SWAP =
    "[&_[data-activity-icon]]:transition-opacity [&_[data-activity-icon]]:duration-150 [&:hover_[data-activity-icon]]:opacity-0 [&[data-state=open]_[data-activity-icon]]:opacity-0 [@media(hover:none)]:[&_[data-activity-icon]]:opacity-0";

  const detailPresence = createCollapsiblePresence(() => open ?? false);

  const handleOpenChange = (next: boolean) => {
    heightPin?.release();

    if (onOpenChange) return onOpenChange(next);

    open = next;
  };
</script>

<Collapsible.Root
  {open}
  onOpenChange={handleOpenChange}
  class={cn("text-muted-foreground relative", isLast ? "pb-0" : "pb-3")}
>
  {#if !isLast}
    <span
      aria-hidden="true"
      class="bg-muted-foreground/30 absolute top-5 bottom-0 left-2 w-px -translate-x-1/2"
    ></span>
  {/if}

  {#if expandable && detail}
    <Collapsible.Trigger
      class={cn(
        ROW,
        ICON_SWAP,
        "group/trigger hover:text-foreground relative w-full cursor-pointer text-left transition-colors",
      )}
      data-part-activity
    >
      {@render children()}
      <ChevronDownIcon
        class="pointer-events-none absolute top-0.5 left-0 size-4 opacity-0 transition-[opacity,transform] group-hover/trigger:opacity-100 group-data-[state=open]/trigger:rotate-180 group-data-[state=open]/trigger:opacity-100 [@media(hover:none)]:opacity-100"
      />
    </Collapsible.Trigger>
    <Collapsible.Content
      class="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden"
    >
      {#if detailPresence.present}
        <div class="ml-7 pt-1">{@render detail()}</div>
      {/if}
    </Collapsible.Content>
  {:else}
    <div class={ROW} data-part-activity>{@render children()}</div>
  {/if}
</Collapsible.Root>
