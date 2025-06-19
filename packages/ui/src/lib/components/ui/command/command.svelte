<script lang="ts" module>
  export type CommandRef = ReturnType<typeof CommandPrimitive.Root>;
</script>

<script lang="ts">
  import { Command as CommandPrimitive } from "bits-ui";
  import { cn } from "$lib/utils.js";

  let {
    ref = $bindable(null),
    value = $bindable(""),
    commandRef = $bindable(null),
    class: className,
    ...restProps
  }: CommandPrimitive.RootProps & { commandRef?: CommandRef | null } = $props();
</script>

<CommandPrimitive.Root
  class={cn(
    "flex h-full w-full flex-col overflow-hidden rounded-md bg-popover text-popover-foreground",
    className
  )}
  bind:value
  bind:ref
  bind:this={commandRef}
  {...restProps}
/>
