<script lang="ts">
  import ArrowBigUp from "@lucide/svelte/icons/arrow-big-up";
  import ChevronUp from "@lucide/svelte/icons/chevron-up";
  import Command from "@lucide/svelte/icons/command";
  import CornerDownLeft from "@lucide/svelte/icons/corner-down-left";
  import Option from "@lucide/svelte/icons/option";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    ctrl?: boolean;
    meta?: boolean;
    shift?: boolean;
    option?: boolean;
    enter?: boolean;
    keys?: string | string[];
    iconClass?: string;
    textClass?: string;
    class?: string;
  }

  const {
    ctrl = false,
    meta = false,
    shift = false,
    option = false,
    keys,
    enter = false,
    iconClass: iconClassName,
    textClass: textClassName,
    class: className,
  }: Props = $props();

  const iconClass = $derived(cn("size-3", iconClassName));
  const textClass = $derived(cn("text-xs", textClassName));

  const isMac = typeof navigator !== "undefined" && navigator.userAgent.includes("Mac");

  const CommandKey = Command;
  const ControlKey = ChevronUp;
  const ShiftKey = ArrowBigUp;
  const OptionKey = Option;
  const EnterKey = CornerDownLeft;

  const keysString = $derived.by(() => {
    if (!keys) return "";
    if (Array.isArray(keys)) return keys.join("+");
    return keys;
  });
</script>

<div
  class={cn(
    "flex items-center gap-0.5 rounded-md bg-muted px-1.5 py-1 text-xs tracking-normal text-muted-foreground",
    className
  )}
>
  {#if ctrl}
    <ControlKey class={iconClass} />
  {/if}
  {#if meta}
    {#if isMac}
      <CommandKey class={iconClass} />
    {:else}
      <ControlKey class={iconClass} />
    {/if}
  {/if}
  {#if shift}
    <ShiftKey class={iconClass} />
  {/if}
  {#if option}
    <OptionKey class={iconClass} />
  {/if}
  {#if keys}
    <span class={textClass}>{keysString}</span>
  {/if}
  {#if enter}
    <EnterKey class={iconClass} />
  {/if}
</div>
