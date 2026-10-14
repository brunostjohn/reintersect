<script lang="ts">
  import type { Snippet } from "svelte";
  import ReintersectWordmark from "@reintersect/ui/components/ReintersectWordmark";
  import * as Tooltip from "@reintersect/ui/components/Tooltip";
  import { setIsPhoneContext } from "@reintersect/ui/isMobile";
  import { cn } from "@reintersect/ui/utils";
  import { REINTERSECT_HOME_URL } from "$lib/constants";

  interface Props {
    headerEnd?: Snippet;
    footer?: Snippet;
    themeColor?: string;
    fill?: boolean;
    children: Snippet;
  }

  const { headerEnd, footer, themeColor, fill = false, children }: Props = $props();

  const COLUMN_CLASS = "mx-auto w-full max-w-3xl px-4 sm:px-6";

  setIsPhoneContext();
</script>

<svelte:head>
  {#if themeColor}
    <meta name="theme-color" content={themeColor}>
  {:else}
    <meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff">
    <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#09090b">
  {/if}
</svelte:head>

<Tooltip.Provider>
  <div
    class={cn(
      "h-full min-h-0 w-full flex-1 bg-background text-foreground",
      fill
        ? "flex flex-col overflow-hidden"
        : "overflow-y-auto overflow-x-hidden overscroll-contain [scrollbar-gutter:stable]",
    )}
    data-testid="connect-viewer-scroller"
    data-viewer-fill={fill ? "" : undefined}
    data-sveltekit-preload-data="tap"
  >
    <div
      class={cn(
        "flex flex-col pt-5 sm:pt-8",
        fill ? "min-h-0 w-full flex-1" : [COLUMN_CLASS, "min-h-full pb-12"],
      )}
    >
      <header class={cn("flex h-8 shrink-0 items-center gap-4", fill && COLUMN_CLASS)}>
        <a
          href={REINTERSECT_HOME_URL}
          class="inline-flex shrink-0 rounded-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ReintersectWordmark class="h-[18px] w-auto" />
        </a>
        {#if headerEnd}
          <div class="min-w-0 flex-1">{@render headerEnd()}</div>
        {/if}
      </header>
      <main
        class={cn(
          "flex flex-1 flex-col pb-[var(--member-pill-clearance,0px)] pt-6 sm:pt-8",
          fill && "min-h-0",
        )}
      >
        {@render children()}
        {#if footer}
          <footer class="mt-auto pt-12">{@render footer()}</footer>
        {/if}
      </main>
    </div>
  </div>
</Tooltip.Provider>
