<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
  import { Collapsible, cn } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { useHeightMotion } from "$lib/components/agents/motion";

  interface Props {
    children: Snippet;
    detail?: Snippet;
    expandable?: boolean;
    isLast?: boolean;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    busy?: boolean;
    triggerAttachment?: Attachment<HTMLElement>;
    trailing?: Snippet;
  }

  let {
    children,
    detail,
    expandable = false,
    isLast = false,
    open,
    onOpenChange,
    busy = false,
    triggerAttachment,
    trailing,
  }: Props = $props();

  const ROW = "grid grid-cols-[1rem_minmax(0,1fr)] items-start gap-x-3 text-sm leading-5";
  const ICON_SWAP =
    "[&_[data-activity-icon]]:transition-opacity [&_[data-activity-icon]]:duration-75 [&:hover_[data-activity-icon]]:opacity-0 [&:focus-visible_[data-activity-icon]]:opacity-0 [&[data-state=open]_[data-activity-icon]]:opacity-0 [@media(hover:none)]:[&_[data-activity-icon]]:opacity-0";

  const motion = useHeightMotion(() => open ?? false);
  const detailId = $props.id();
  const mountedLast = untrack(() => isLast);
  const railDraws = $derived(mountedLast && !isLast);

  const handleOpenChange = (next: boolean) => {
    if (onOpenChange) return onOpenChange(next);

    open = next;
  };
</script>

<Collapsible.Root
  bind:open={() => open ?? false, handleOpenChange}
  class={cn("text-muted-foreground relative", isLast ? "pb-0" : "pb-3")}
>
  {#if !isLast}
    <span
      aria-hidden="true"
      class={cn(
        "bg-muted-foreground/30 absolute start-2 top-5 bottom-0 w-px -translate-x-1/2",
        railDraws && "animate-chain-rail-draw origin-top motion-reduce:animate-none",
      )}
    ></span>
  {/if}

  {#if expandable && detail}
    <Collapsible.Trigger>
      {#snippet child({ props })}
        <button
          type="button"
          {...props}
          aria-controls={detailId}
          aria-busy={busy || undefined}
          data-part-activity
          class={cn(
            ROW,
            ICON_SWAP,
            "group/trigger hover:text-foreground focus-visible:ring-ring relative w-full cursor-pointer text-start transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:outline-none",
          )}
          {@attach triggerAttachment}
        >
          {@render children()}
          <ChevronDownIcon
            class="pointer-events-none absolute start-0 top-0.5 size-4 opacity-0 transition-[opacity,transform] duration-100 group-hover/trigger:opacity-100 group-focus-visible/trigger:opacity-100 group-data-[state=open]/trigger:rotate-180 group-data-[state=open]/trigger:opacity-100 motion-reduce:transition-none [@media(hover:none)]:opacity-100"
          />
        </button>
      {/snippet}
    </Collapsible.Trigger>
    <div
      id={detailId}
      {@attach motion.attach}
      class="overflow-hidden"
      data-state={open ? "open" : "closed"}
      hidden={!motion.present}
    >
      {#if motion.present}
        <div class="ms-7 pt-1">{@render detail()}</div>
      {/if}
    </div>
  {:else}
    <div class={ROW} data-part-activity>{@render children()}</div>
  {/if}

  {#if trailing}
    <div class="ms-7 pt-2">{@render trailing()}</div>
  {/if}
</Collapsible.Root>
