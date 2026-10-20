<script lang="ts">
  import type { WithElementRef } from "bits-ui";
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    class: className,
    children,
    ...restProps
  }: WithElementRef<HTMLAttributes<HTMLElement>> = $props();
</script>

<div
  bind:this={ref}
  data-sidebar="menu-badge"
  class={cn(
    "pointer-events-none absolute right-1 flex h-5 min-w-5 select-none items-center justify-center rounded-md px-1 text-xs font-medium tabular-nums text-sidebar-foreground",
    "peer-hover/menu-button:text-sidebar-accent-foreground peer-data-[active=true]/menu-button:text-sidebar-accent-foreground",
    "peer-data-[size=sm]/menu-button:top-1 max-md:peer-data-[size=sm]/menu-button:top-3",
    "peer-data-[size=default]/menu-button:top-1 max-md:peer-data-[size=default]/menu-button:top-3",
    "peer-data-[size=lg]/menu-button:top-2.5 max-md:peer-data-[size=lg]/menu-button:top-3",
    "group-data-[collapsible=icon]:hidden",
    "group-has-[[data-sidebar=menu-action]]/menu-item:max-md:right-12",
    "md:group-has-[[data-sidebar=menu-action]]/menu-item:group-hover/menu-item:opacity-0 md:group-has-[[data-sidebar=menu-action]]/menu-item:group-focus-within/menu-item:opacity-0 md:group-has-[[data-sidebar=menu-action][data-state=open]]/menu-item:opacity-0",
    className
  )}
  {...restProps}
>
  {@render children?.()}
</div>
