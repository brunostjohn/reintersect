<script module lang="ts">
  export const SELECT_TRIGGER_CLASS =
    "flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 data-[placeholder]:text-muted-foreground [&>span]:line-clamp-1";

  export const SELECT_TRIGGER_ICON_CLASS = "size-4 opacity-50";
</script>

<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { Select as SelectPrimitive, type WithoutChild } from "bits-ui";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    class: className,
    children,
    ...restProps
  }: WithoutChild<SelectPrimitive.TriggerProps> = $props();
</script>

<SelectPrimitive.Trigger bind:ref class={cn(SELECT_TRIGGER_CLASS, className)} {...restProps}>
  {@render children?.()}
  <ChevronDown class={SELECT_TRIGGER_ICON_CLASS} />
</SelectPrimitive.Trigger>
