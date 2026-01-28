<script lang="ts">
  import { ArrowBigUp, ChevronUp, CornerDownLeft, Option, Command } from "@reintersect/ui/icons";
  import { cn } from "@reintersect/ui";

  interface Props {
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

  const isMac = navigator.userAgent.includes("Mac");

  const CommandKey = Command;
  const ControlKey = ChevronUp;
  const ShiftKey = ArrowBigUp;
  const OptionKey = Option;
  const EnterKey = CornerDownLeft;

  const keysString = $derived(keys ? (Array.isArray(keys) ? keys.join("+") : keys) : "");
</script>

<div
  class={cn(
    "bg-muted text-muted-foreground flex items-center gap-0.5 rounded-md p-1 text-xs",
    className
  )}
>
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
