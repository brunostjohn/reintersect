<script lang="ts">
  import type { WithElementRef } from "bits-ui";
  import type { HTMLAttributes } from "svelte/elements";
  import { m } from "@reintersect/copy/messages";
  import * as Sheet from "#lib/components/ui/sheet/index.js";
  import { SIDEBAR_WIDTH_MOBILE } from "#lib/components/ui/sidebar/constants.js";
  import { useSidebar } from "#lib/components/ui/sidebar/context.svelte.js";
  import { cn } from "#lib/utils.js";

  let {
    ref = $bindable(null),
    side = "left",
    variant = "sidebar",
    collapsible = "offcanvas",
    class: className,
    children,
    sidebarClass,
    ...restProps
  }: WithElementRef<HTMLAttributes<HTMLDivElement>> & {
    side?: "left" | "right";
    variant?: "sidebar" | "floating" | "inset";
    collapsible?: "offcanvas" | "icon" | "none";
    sidebarClass?: string;
  } = $props();

  const sidebar = useSidebar();

  $effect(() => {
    if (variant !== "inset" || collapsible === "none" || sidebar.isMobile) return;

    sidebar.inset = true;

    return () => {
      sidebar.inset = false;
    };
  });
</script>

{#if collapsible === "none"}
  <div
    class={cn(
      "flex h-full w-[var(--sidebar-width)] flex-col bg-sidebar text-sidebar-foreground",
      className
    )}
    bind:this={ref}
    {...restProps}
  >
    {@render children?.()}
  </div>
{:else if sidebar.isMobile}
  <Sheet.Root bind:open={sidebar.openMobile} {...restProps}>
    <Sheet.Content
      data-sidebar="sidebar"
      data-mobile="true"
      class="w-[var(--sidebar-width)] bg-sidebar p-0 text-sidebar-foreground [&>button]:hidden"
      style="--sidebar-width: {SIDEBAR_WIDTH_MOBILE};"
      {side}
    >
      <Sheet.Title class="sr-only">{m.ui_sidebar_navigation()}</Sheet.Title>
      <div
        class="flex h-full w-full flex-col pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)]"
      >
        {@render children?.()}
      </div>
    </Sheet.Content>
  </Sheet.Root>
{:else}
  <div
    bind:this={ref}
    class="group peer hidden text-sidebar-foreground lg:block"
    data-state={sidebar.state}
    data-collapsible={sidebar.state === "collapsed" ? collapsible : ""}
    data-variant={variant}
    data-side={side}
  >
    <!-- This is what handles the sidebar gap on desktop -->
    <div
      class={cn(
        "relative h-svh w-[var(--sidebar-width)] bg-transparent transition-[width] duration-200 ease-linear",
        "group-data-[collapsible=offcanvas]:w-0",
        "group-data-[side=right]:rotate-180",
        variant === "floating" || variant === "inset"
          ? "group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)_+_theme(spacing.4))]"
          : "group-data-[collapsible=icon]:w-[var(--sidebar-width-icon)]"
      )}
    ></div>
    <div
      class={cn(
        "fixed inset-y-0 z-10 hidden h-svh w-[var(--sidebar-width)] transition-[left,right,width] duration-200 ease-linear lg:flex",
        side === "left"
          ? "left-0 group-data-[collapsible=offcanvas]:left-[calc(var(--sidebar-width)*-1)]"
          : "right-0 group-data-[collapsible=offcanvas]:right-[calc(var(--sidebar-width)*-1)]",
        // Adjust the padding for floating and inset variants.
        variant === "floating" || variant === "inset"
          ? "p-2 group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)_+_theme(spacing.4)_+2px)]"
          : "group-data-[collapsible=icon]:w-[var(--sidebar-width-icon)] group-data-[side=left]:border-r group-data-[side=right]:border-l",
        className
      )}
      {...restProps}
    >
      <div
        data-sidebar="sidebar"
        class={cn(
          "flex h-full w-full flex-col bg-sidebar group-data-[variant=floating]:rounded-lg group-data-[variant=floating]:border group-data-[variant=floating]:border-sidebar-border group-data-[variant=floating]:shadow",
          sidebarClass
        )}
      >
        {@render children?.()}
      </div>
    </div>
  </div>
{/if}
